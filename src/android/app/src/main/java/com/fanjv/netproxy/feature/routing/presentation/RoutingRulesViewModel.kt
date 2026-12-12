package com.fanjv.netproxy.feature.routing.presentation

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.fanjv.netproxy.core.api.ModuleApiException
import com.fanjv.netproxy.core.ui.userMessage
import com.fanjv.netproxy.feature.apps.data.AppIconCache
import com.fanjv.netproxy.feature.apps.data.AppPackageRepository
import com.fanjv.netproxy.feature.apps.presentation.AppInfoModel
import com.fanjv.netproxy.feature.proxy.data.editablePolicyTypes
import com.fanjv.netproxy.feature.proxy.data.names
import com.fanjv.netproxy.feature.proxy.data.parsePolicySection
import com.fanjv.netproxy.feature.proxy.data.text
import com.fanjv.netproxy.feature.routing.model.LocalRuleDocument
import com.fanjv.netproxy.feature.routing.model.LocalRuleSet
import com.fanjv.netproxy.feature.routing.model.RuleField
import com.fanjv.netproxy.feature.routing.model.RuleInputError
import com.fanjv.netproxy.feature.routing.model.policyRule
import com.fanjv.netproxy.feature.routing.model.simpleRule
import com.fanjv.netproxy.feature.settings.data.ConfigRepository
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

internal data class RuleIdentity(val target: LocalRuleSet, val index: Int)

internal data class RuleEditor(val identity: RuleIdentity?, val visible: Boolean = true, val id: Long = 0L)

internal data class RuleDraft(
    val target: LocalRuleSet,
    val index: Int? = null,
    val field: RuleField? = RuleField.DomainSuffix,
    val text: String = "",
    val policyTag: String? = null,
    val insertion: Int? = null,
    val reviewInsertion: Boolean = false,
    val sourceTarget: LocalRuleSet = target,
) {
    val replacementIndex: Int? get() = index.takeIf { target == sourceTarget }
}

internal data class RuleFileState(
    val document: LocalRuleDocument? = null,
    val revision: String = "",
    val requiresReload: Boolean = false,
    val invalidDocument: Boolean = false,
    val error: String = "",
)

internal data class RoutingRulesState(
    val files: Map<LocalRuleSet, RuleFileState> = LocalRuleSet.entries.associateWith { RuleFileState() },
    val isLoading: Boolean = false,
    val isSaving: Boolean = false,
    val draft: RuleDraft? = null,
    val deleting: RuleIdentity? = null,
    val inputError: RuleInputError? = null,
    val policyGroups: Map<String, Boolean> = emptyMap(),
    val editor: RuleEditor? = null,
    val appNames: Map<String, String> = emptyMap(),
) {
    val policyTargets: List<String> get() {
        val original = draft?.takeIf { it.sourceTarget == LocalRuleSet.Policy }?.index?.let { index ->
            files[LocalRuleSet.Policy]?.document?.rules?.getOrNull(index)?.policyRule()?.first
        }
        return policyGroups.filter { (tag, subgroup) -> !subgroup || tag == original }.keys.toList()
    }

    val rules: List<RuleIdentity> get() = LocalRuleSet.entries.flatMap { target ->
        files.getValue(target).document?.editableIndices?.map { RuleIdentity(target, it) }.orEmpty()
    }
    val hasDocuments: Boolean get() = files.values.any { it.document != null }
    val isEmpty: Boolean get() = rules.isEmpty() && files.values.all { it.document != null && !it.requiresReload && it.error.isEmpty() }
    val canAdd: Boolean get() = LocalRuleSet.entries.any(::canAddTo)

    fun canAddTo(target: LocalRuleSet): Boolean = editable(target) && (target != LocalRuleSet.Policy ||
        policyTargets.isNotEmpty())

    fun canSave(draft: RuleDraft): Boolean = editable(draft.target) &&
        (draft.index == null || editable(draft.sourceTarget)) && (draft.target != LocalRuleSet.Policy ||
        (draft.policyTag in policyTargets && (draft.replacementIndex != null || policyInsertion(draft) != null)))

    fun needsInsertion(draft: RuleDraft): Boolean = draft.target == LocalRuleSet.Policy && draft.replacementIndex == null &&
        (draft.reviewInsertion || files.getValue(draft.target).document?.automaticPolicyInsertion == null)

    fun policyInsertion(draft: RuleDraft): Int? {
        val document = files.getValue(LocalRuleSet.Policy).document ?: return null
        return if (needsInsertion(draft)) draft.insertion?.takeIf { it in 0..document.rules.size }
        else document.automaticPolicyInsertion
    }

    fun showPageError(target: LocalRuleSet): Boolean = target != draft?.target && target != draft?.sourceTarget && target != deleting?.target &&
        files.getValue(target).let { it.error.isNotEmpty() || it.requiresReload }

    fun canOpen(target: LocalRuleSet): Boolean = files.getValue(target).let {
        it.document != null && !isSaving && !it.requiresReload
    }

    fun editable(target: LocalRuleSet): Boolean = !isLoading && canOpen(target)

    fun withFile(target: LocalRuleSet, file: RuleFileState): RoutingRulesState = copy(files = files + (target to file))
}

internal class RoutingRulesViewModel(
    private val repository: ConfigRepository,
    private val packages: AppPackageRepository,
    scope: CoroutineScope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate),
) : ViewModel(scope) {
    private val mutableState = MutableStateFlow(RoutingRulesState())
    val state = mutableState.asStateFlow()
    private var nextEditorId = 0L
    private var refreshJob: Job? = null

    suspend fun installedApps(): List<AppInfoModel> {
        val snapshot = packages.snapshot()
        return withContext(Dispatchers.Default) {
            // package_name matches all profiles; use the owner entry when available.
            snapshot.users.sortedBy { it.id }.asSequence()
                .flatMap { it.apps.asSequence() }
                .distinctBy { it.packageName }
                .map { AppInfoModel(it.packageName, it.label.ifBlank { it.packageName }, iconKey = it.iconKey) }
                .sortedWith(compareBy(String.CASE_INSENSITIVE_ORDER, AppInfoModel::label).thenBy(AppInfoModel::packageName))
                .toList()
        }
    }

    suspend fun loadAppIcons(keys: Collection<String>) {
        AppIconCache.loadMissing(keys, packages)
    }

    fun selectTarget(target: LocalRuleSet) {
        val current = state.value
        val draft = current.draft ?: return
        if (draft.field == null || current.isLoading || current.isSaving || target == draft.target ||
            (draft.index != null && !current.editable(draft.sourceTarget))) return
        mutableState.update {
            it.copy(draft = draft.copy(target = target, policyTag = null, insertion = null, reviewInsertion = false))
        }
    }

    fun selectPolicy(tag: String) {
        val current = state.value
        val draft = current.draft ?: return
        if (draft.target != LocalRuleSet.Policy || current.isLoading || current.isSaving || tag !in current.policyTargets) return
        mutableState.update { it.copy(draft = draft.copy(policyTag = tag)) }
    }

    fun selectPolicyTarget(tag: String) {
        val current = state.value
        val draft = current.draft ?: return
        if (draft.field == null || current.isLoading || current.isSaving || tag !in current.policyTargets) return
        if (draft.target == LocalRuleSet.Policy && tag == draft.policyTag) return
        mutableState.update {
            it.copy(draft = draft.copy(target = LocalRuleSet.Policy, policyTag = tag, insertion = null, reviewInsertion = false))
        }
    }

    fun selectInsertion(position: Int, revision: String) {
        val current = state.value
        val draft = current.draft ?: return
        val file = current.files.getValue(LocalRuleSet.Policy)
        if (!current.editable(LocalRuleSet.Policy) || !current.needsInsertion(draft) ||
            file.revision != revision || position !in 0..file.document!!.rules.size) return
        mutableState.update { it.copy(draft = draft.copy(insertion = position)) }
    }

    fun reloadPolicyDraft() {
        val current = state.value
        val draft = current.draft ?: return
        val target = LocalRuleSet.Policy
        val file = current.files.getValue(target)
        if (draft.target != target || draft.replacementIndex != null || !file.requiresReload ||
            current.isLoading || current.isSaving) return
        mutableState.update {
            it.copy(isLoading = true, draft = draft.copy(insertion = null, reviewInsertion = true))
        }
        viewModelScope.launch {
            try {
                val updated = readFile(target, file)
                val targets = readPolicyTargets()
                mutableState.update { it.copy(policyGroups = targets).withFile(target, updated) }
            } finally {
                mutableState.update { it.copy(isLoading = false) }
            }
        }
    }

    fun openEditor(identity: RuleIdentity?, revision: String?, discardDraft: Boolean = false) {
        val current = state.value
        if (!discardDraft && current.editor?.visible == true) return
        if (current.isSaving) return
        val replacingHidden = current.editor != null && !current.editor.visible
        if (current.isLoading && refreshJob?.isActive == true) {
            refreshJob?.cancel()
            mutableState.update { it.copy(isLoading = false) }
        }
        refresh(discardDraft || replacingHidden, RuleEditor(identity, id = ++nextEditorId), revision)
    }

    fun refresh(discardDraft: Boolean = false) {
        if (state.value.editor == null || discardDraft) refresh(discardDraft, editor = null)
    }

    private fun refresh(discardDraft: Boolean, editor: RuleEditor?, revision: String? = null) {
        val current = state.value
        if (current.isLoading || current.isSaving || (!discardDraft && (current.draft != null || current.deleting != null))) return
        mutableState.update {
            it.copy(isLoading = true, draft = null, deleting = null, inputError = null, editor = editor ?: it.editor)
        }
        refreshJob = viewModelScope.launch {
            val (files, policyGroups, appNames) = coroutineScope {
                val names = async { current.appNames.ifEmpty { readAppNames() } }
                val groups = async { readPolicyTargets() }
                val files = LocalRuleSet.entries.map { target ->
                    async { target to readFile(target, current.files.getValue(target)) }
                }
                Triple(files.awaitAll().toMap(), groups.await(), names.await())
            }
            ensureActive()
            mutableState.update {
                val loaded = it.copy(files = files, policyGroups = policyGroups, appNames = appNames, isLoading = false)
                if (editor == null || loaded.editor !== editor) return@update loaded
                val identity = editor.identity
                when {
                    identity == null -> loaded.withNewDraft()
                    revision != null && files.getValue(identity.target).revision == revision ->
                        loaded.withRuleDraft(identity)
                    else -> loaded
                }
            }
        }
    }

    private suspend fun readAppNames(): Map<String, String> = try {
        installedApps().associate { it.packageName to it.label }
    } catch (error: Exception) {
        if (error is CancellationException) throw error
        emptyMap()
    }

    private suspend fun readFile(target: LocalRuleSet, fallback: RuleFileState): RuleFileState = try {
        val snapshot = repository.readSnapshot(target.target)
        val document = withContext(Dispatchers.Default) {
            try {
                LocalRuleDocument.parse(snapshot.content, target == LocalRuleSet.Policy)
            } catch (error: IllegalArgumentException) {
                null
            } catch (error: IllegalStateException) {
                null
            }
        }
        RuleFileState(document, snapshot.revision, requiresReload = document == null, invalidDocument = document == null)
    } catch (error: Exception) {
        if (error is CancellationException) throw error
        fallback.copy(requiresReload = true, error = error.userMessage())
    }

    private suspend fun readPolicyTargets(): Map<String, Boolean> = try {
        val groups = parsePolicySection(repository.read("singbox/outbounds"), "outbounds")
        val members = groups.filter { it.text("type") == "selector" }.flatMapTo(mutableSetOf()) { it.names("outbounds") }
        groups.filter { it.text("tag").isNotBlank() && it.text("type") in editablePolicyTypes }
            .associate { it.text("tag") to (it.text("type") == "urltest" && it.text("tag") in members) }
    } catch (error: Exception) {
        if (error is CancellationException) throw error
        emptyMap()
    }

    fun add() {
        mutableState.update { it.withNewDraft() }
    }

    fun edit(identity: RuleIdentity) {
        mutableState.update { it.withRuleDraft(identity) }
    }

    private fun RoutingRulesState.withNewDraft(): RoutingRulesState {
        if (draft != null || deleting != null) return this
        val target = LocalRuleSet.entries.firstOrNull(::canAddTo) ?: return this
        return copy(draft = RuleDraft(target), inputError = null)
            .withFile(target, files.getValue(target).copy(error = ""))
    }

    private fun RoutingRulesState.withRuleDraft(identity: RuleIdentity): RoutingRulesState {
        if (!editable(identity.target) || draft != null || deleting != null) return this
        val file = files.getValue(identity.target)
        val document = file.document!!
        if (identity.index !in document.editableIndices) return this
        val rule = document.rules[identity.index]
        val policy = if (identity.target == LocalRuleSet.Policy) rule.policyRule() else null
        val simple = policy?.second ?: rule.simpleRule()
        return copy(draft = RuleDraft(identity.target, identity.index, simple?.field,
            simple?.values?.joinToString("\n").orEmpty(), policy?.first), inputError = null)
            .withFile(identity.target, file.copy(error = ""))
    }

    fun updateDraft(field: RuleField, text: String) {
        val current = state.value
        val draft = current.draft ?: return
        if (current.isSaving || current.deleting != null || draft.field == null) return
        mutableState.update {
            val file = it.files.getValue(draft.target)
            it.copy(draft = draft.copy(field = field, text = text), inputError = null)
                .withFile(draft.target, file.copy(error = if (file.requiresReload) file.error else ""))
        }
    }

    fun requestDelete(identity: RuleIdentity) {
        val current = state.value
        if (!current.editable(identity.target) || identity.index !in current.files.getValue(identity.target).document!!.editableIndices) return
        mutableState.update { it.copy(
            draft = it.draft?.takeIf { draft -> draft.sourceTarget == identity.target && draft.index == identity.index },
            deleting = identity, inputError = null,
        )
            .withFile(identity.target, it.files.getValue(identity.target).copy(error = "")) }
    }

    fun cancelDelete() {
        if (!state.value.isSaving) mutableState.update { it.copy(deleting = null) }
    }

    fun closeEditor() {
        if (!state.value.isSaving) mutableState.update {
            it.copy(editor = it.editor?.copy(visible = false), deleting = null)
        }
    }

    fun dismiss(editorId: Long? = null) {
        if (!state.value.isSaving) mutableState.update { current ->
            if (editorId != null && current.editor?.id != editorId) current
            else current.copy(editor = null, draft = null, deleting = null, inputError = null)
        }
    }

    fun save() {
        val current = state.value
        val draft = current.draft ?: return
        val field = draft.field ?: return
        if (current.deleting != null || !current.canSave(draft)) return
        val error = field.inputError(draft.text)
        if (error != null) {
            mutableState.update { it.copy(inputError = error) }
            return
        }
        val rule = if (draft.target == LocalRuleSet.Policy) field.policyRule(draft.text, requireNotNull(draft.policyTag))
            else field.rule(draft.text)
        val insertion = if (draft.target == LocalRuleSet.Policy && draft.replacementIndex == null) current.policyInsertion(draft) else null
        val source = draft.index?.takeIf { draft.target != draft.sourceTarget }?.let { RuleIdentity(draft.sourceTarget, it) }
        val document = current.files.getValue(draft.target).document!!.replace(draft.replacementIndex, rule, insertion)
        apply(draft.target, document, source)
    }

    fun delete() {
        val current = state.value
        val identity = current.deleting ?: return
        if (!current.editable(identity.target)) return
        apply(identity.target, current.files.getValue(identity.target).document!!.remove(identity.index))
    }

    private suspend fun writeFile(target: LocalRuleSet, document: LocalRuleDocument, revision: String): RuleFileState {
        val content = withContext(Dispatchers.Default) { document.content() }
        return RuleFileState(document, repository.apply(target.target, content, revision))
    }

    private fun apply(target: LocalRuleSet, document: LocalRuleDocument, source: RuleIdentity? = null) {
        val current = state.value
        val file = current.files.getValue(target)
        mutableState.update { it.copy(isSaving = true).withFile(target, file.copy(error = "")) }
        viewModelScope.launch {
            val destination = try {
                writeFile(target, document, file.revision)
            } catch (error: Exception) {
                if (error is CancellationException) throw error
                val unchanged = if ((error as? ModuleApiException)?.resultCode == "config.conflict") false else try {
                    repository.readSnapshot(target.target).revision == file.revision
                } catch (readError: Exception) {
                    if (readError is CancellationException) throw readError
                    false
                }
                // 仅确认原 revision 未变化时允许修正草稿重试，不拿新 revision 覆盖旧快照。
                mutableState.update { it.copy(isSaving = false).withFile(target, file.copy(requiresReload = !unchanged, error = error.userMessage())) }
                return@launch
            }
            val sourceUpdated = if (source != null) {
                val original = current.files.getValue(source.target)
                try {
                    writeFile(source.target, original.document!!.remove(source.index), original.revision)
                } catch (error: Exception) {
                    if (error is CancellationException) throw error
                    val (freshDestination, freshSource) = coroutineScope {
                        val destinationRead = async { readFile(target, destination) }
                        val sourceRead = async { readFile(source.target, original) }
                        destinationRead.await() to sourceRead.await()
                    }
                    // The destination has been written. Retrying the old draft could insert a duplicate.
                    mutableState.update {
                        it.copy(isSaving = false, draft = null, inputError = null)
                            .withFile(target, freshDestination)
                            .withFile(source.target, freshSource.copy(error = error.userMessage()))
                    }
                    return@launch
                }
            } else null
            mutableState.update {
                val saved = it.copy(
                    isSaving = false, draft = if (it.editor != null) it.draft else null, deleting = null,
                    inputError = null, editor = it.editor?.copy(visible = false),
                ).withFile(target, destination)
                if (source != null && sourceUpdated != null) saved.withFile(source.target, sourceUpdated) else saved
            }
        }
    }
}

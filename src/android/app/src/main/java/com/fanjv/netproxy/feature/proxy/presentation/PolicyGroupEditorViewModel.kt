package com.fanjv.netproxy.feature.proxy.presentation

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.fanjv.netproxy.core.api.ModuleApiException
import com.fanjv.netproxy.core.ui.UiText
import com.fanjv.netproxy.core.ui.toUiText
import com.fanjv.netproxy.feature.catalog.data.SubscriptionRepository
import com.fanjv.netproxy.feature.proxy.data.PolicyGroupDocument
import com.fanjv.netproxy.feature.proxy.data.PolicyGroupDraft
import com.fanjv.netproxy.feature.proxy.data.PolicyRegionPreset
import com.fanjv.netproxy.feature.proxy.data.PolicyRepository
import com.fanjv.netproxy.feature.proxy.data.PROXY_POLICY_TAG
import com.fanjv.netproxy.feature.proxy.data.autoTagOf
import com.fanjv.netproxy.feature.proxy.data.regionPresets
import com.fanjv.netproxy.feature.proxy.data.withRegions
import com.fanjv.netproxy.feature.proxy.data.text
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

internal class PolicyGroupEditorViewModel(
    private val repository: PolicyRepository,
    private val subscriptions: SubscriptionRepository,
    scope: CoroutineScope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate),
) : ViewModel(scope) {
    private val editState = MutableStateFlow<PolicyEditorState?>(null)
    val editor = editState.asStateFlow()

    fun openEditor(tag: String?) {
        if (editState.value?.let { it.loading || it.document != null || it.saved } == true) return
        load(tag)
    }

    /** 配置在编辑期间被其它操作改写：放弃当前草稿，按最新配置重新读取。 */
    fun reload() = load(editState.value?.originalTag)

    private fun load(tag: String?) {
        editState.value = PolicyEditorState(tag)
        viewModelScope.launch {
            try {
                val document = repository.openEditor(tag)
                ensureActive()
                val regions = PolicyRegionPreset.available(loadNodeTags())
                ensureActive()
                editState.value = PolicyEditorState(
                    originalTag = tag,
                    document = document,
                    draft = document.initial,
                    loading = false,
                    regions = regions,
                )
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                ensureActive()
                editState.value = PolicyEditorState(tag, loading = false, error = error.toUiText())
            }
        }
    }

    /**
     * 汇总所有资源里的节点标签，用于判断哪些地区真的有节点。
     * 单个订阅读取失败时跳过，不影响其余地区。
     */
    private suspend fun loadNodeTags(): List<String> {
        val groups = try {
            subscriptions.list()
        } catch (error: CancellationException) {
            throw error
        } catch (_: Exception) {
            return emptyList()
        }
        return groups.filter { it.nodeCount > 0 }.flatMap { group ->
            val details = try {
                subscriptions.details(group.id)
            } catch (error: CancellationException) {
                throw error
            } catch (_: Exception) {
                return@flatMap emptyList()
            }
            details.nodes.map { "${group.runtimeTag}/${it.tag}" }
        }
    }

    /** 切换一个地区：已选中则移除，未选中则追加；移空即退出地区模式。 */
    fun toggleRegion(preset: PolicyRegionPreset) {
        editState.update { current ->
            val draft = current?.draft ?: return@update current
            val selected = draft.regionPresets
            val next = (if (preset in selected) selected - preset else selected + preset)
                .sortedBy { it.ordinal }
            if (next.isEmpty()) return@update restoreOutsideRegion(current, draft)
            val blockTag = current.document?.outbounds
                ?.firstOrNull { it.text("type") == "block" }
                ?.text("tag")
                ?.takeIf(String::isNotBlank)
                ?: "block"
            current.copy(
                draft = draft.withRegions(next, blockTag, current.originalTag),
                regionRestore = current.regionRestore ?: draft,
                error = UiText.Empty,
            )
        }
    }

    /** 退出地区模式：恢复应用前的草稿；没有快照时只清掉筛选条件。 */
    fun clearRegion() {
        editState.update { current ->
            val draft = current?.draft ?: return@update current
            restoreOutsideRegion(current, draft)
        }
    }

    private fun restoreOutsideRegion(
        state: PolicyEditorState,
        draft: PolicyGroupDraft,
    ): PolicyEditorState {
        val restored = state.regionRestore ?: draft.copy(
            include = "",
            exclude = "",
        )
        return state.copy(draft = restored, regionRestore = null, error = UiText.Empty)
    }

    fun changeGroupDraft(change: (PolicyGroupDraft) -> PolicyGroupDraft) {
        editState.update { current ->
            if (current == null || current.saving || current.conflict) current
            else current.copy(draft = current.draft?.let(change), error = UiText.Empty)
        }
    }

    fun saveEditor() {
        val current = editState.value ?: return
        val document = current.document ?: return
        val draft = current.draft ?: return
        if (!current.canSave) return
        editState.value = current.copy(saving = true, error = UiText.Empty)
        viewModelScope.launch {
            try {
                repository.saveGroup(document, draft)
                ensureActive()
                editState.value = current.copy(saved = true)
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                ensureActive()
                val conflict = (error as? ModuleApiException)?.resultCode == "config.conflict"
                editState.value = current.copy(error = error.toUiText(), conflict = conflict)
            }
        }
    }
}

internal data class PolicyEditorState(
    val originalTag: String?,
    val document: PolicyGroupDocument? = null,
    val draft: PolicyGroupDraft? = null,
    val loading: Boolean = true,
    val saving: Boolean = false,
    val conflict: Boolean = false,
    val saved: Boolean = false,
    val error: UiText = UiText.Empty,
    /** 当前节点里确实存在的地区，按枚举顺序。 */
    val regions: List<PolicyRegionPreset> = emptyList(),
    /** 进入地区模式前的草稿快照，用于「清除地区」还原。 */
    val regionRestore: PolicyGroupDraft? = null,
) {
    val canSave: Boolean get() {
        val value = draft ?: return false
        val base = document ?: return false
        val tag = originalTag ?: value.tag.trim()
        return !loading && !saving && !conflict && !saved && value != base.initial &&
            tag.isNotEmpty() && value.hasMembers && tag !in value.outbounds &&
            value.type in base.typeChoices &&
            (!value.addAuto || (value.type == "selector" && base.canAddAuto)) &&
            // Proxy 的节点全来自订阅范围：关掉「全部」却没指定订阅时，自动组会没有任何候选。
            (originalTag != PROXY_POLICY_TAG || value.useAll || value.providers.isNotEmpty()) &&
            (if (originalTag != null) value.tag == originalTag
            else tag !in base.memberTags && autoTagOf(tag) !in base.memberTags)
    }
}

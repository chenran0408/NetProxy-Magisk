package com.fanjv.netproxy

import android.graphics.drawable.Icon
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

/** 快捷设置磁贴：一键切换代理服务的启停，并同步磁贴状态。 */
class NetProxyTileService : TileService() {

    private val serviceScope = CoroutineScope(Dispatchers.Main + SupervisorJob())
    private var refreshJob: Job? = null
    private var toggleJob: Job? = null
    private var lastKnownRunning: Boolean? = null

    private val repository
        get() = (application as NetProxyApplication).container.serviceRepository

    override fun onStartListening() {
        super.onStartListening()
        refreshTile()
    }

    override fun onClick() {
        super.onClick()
        if (toggleJob?.isActive == true) return

        // 先记下点击前的确定状态，动作失败时用它回滚，不能把乐观状态留在磁贴上。
        val previous = lastKnownRunning
        val currentRunning = previous ?: when (qsTile?.state) {
            Tile.STATE_ACTIVE -> true
            Tile.STATE_INACTIVE -> false
            else -> false
        }
        val targetRunning = !currentRunning

        refreshJob?.cancel()
        lastKnownRunning = targetRunning
        applyTileState(targetRunning)

        toggleJob = serviceScope.launch {
            try {
                repository.action(if (targetRunning) "start" else "stop")
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                val fallback = previous ?: !targetRunning
                lastKnownRunning = fallback
                applyTileState(fallback)
                return@launch
            }
            syncTileState()
        }
    }

    private fun refreshTile() {
        if (toggleJob?.isActive == true) return
        refreshJob?.cancel()
        refreshJob = serviceScope.launch {
            syncTileState()
        }
    }

    /** 返回 null 表示状态未知；此时保留上一次确认值，不把磁贴猜成关闭。 */
    private suspend fun syncTileState(): Boolean? {
        return try {
            val isRunning = repository.status().state in
                    setOf("preparing", "starting", "ready")
            lastKnownRunning = isRunning
            applyTileState(isRunning)
            isRunning
        } catch (error: Exception) {
            if (error is CancellationException) throw error
            null
        }
    }

    private fun applyTileState(isRunning: Boolean) {
        val tile = qsTile ?: return
        tile.state = if (isRunning) Tile.STATE_ACTIVE else Tile.STATE_INACTIVE
        tile.icon = Icon.createWithResource(
            this,
            if (isRunning) R.drawable.ic_qs_active else R.drawable.ic_qs_inactive
        )
        tile.updateTile()
    }

    override fun onDestroy() {
        super.onDestroy()
        serviceScope.cancel()
    }
}

package dev.tradecraft.app

import android.app.Notification
import android.content.Intent
import android.os.SystemClock
import android.util.LruCache
import androidx.core.app.NotificationCompat
import android.provider.Telephony
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import com.facebook.react.HeadlessJsTaskService
import com.facebook.react.bridge.Arguments
import com.facebook.react.jstasks.HeadlessJsTaskConfig

class TradecraftListener : NotificationListenerService() {
    private val recent = LruCache<Pair<String, Int>, Long>(64)

    override fun onNotificationPosted(event: StatusBarNotification) {
        if (event.packageName != "com.whatsapp" && event.packageName != Telephony.Sms.getDefaultSmsPackage(this)) return
        val notification = event.notification
        if (notification.flags and Notification.FLAG_GROUP_SUMMARY != 0) return
        val messages = NotificationCompat.MessagingStyle.extractMessagingStyleFromNotification(notification)?.messages
        val latest = messages?.lastOrNull()
        if (latest != null && latest.person == null) return
        val text = (latest?.text ?: notification.extras.getCharSequence(Notification.EXTRA_BIG_TEXT)
            ?: notification.extras.getCharSequence(Notification.EXTRA_TEXT))?.toString() ?: return
        if (text.isBlank() || text.length > 8192) return
        val key = event.key to text.hashCode()
        val now = SystemClock.elapsedRealtime()
        if (recent.get(key)?.let { now - it < 60000L } == true) return
        try {
            startService(Intent(this, TradecraftTask::class.java).putExtra("text", text)) ?: return
            recent.put(key, now)
        } catch (_: IllegalStateException) {
            return
        }
    }
}

class TradecraftTask : HeadlessJsTaskService() {
    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        super.onStartCommand(intent, flags, startId)
        return START_NOT_STICKY
    }

    override fun getTaskConfig(intent: Intent?): HeadlessJsTaskConfig? {
        val text = intent?.getStringExtra("text") ?: return null
        val data = Arguments.createMap().apply { putString("text", text) }
        return HeadlessJsTaskConfig("TradecraftCheck", data, 15000L, true)
    }
}

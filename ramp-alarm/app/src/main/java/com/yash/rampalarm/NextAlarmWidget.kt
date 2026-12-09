package com.yash.rampalarm

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews

/** Home-screen widget: next ring, and how long until it. */
class NextAlarmWidget : AppWidgetProvider() {

    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        appWidgetIds.forEach { appWidgetManager.updateAppWidget(it, build(context)) }
    }

    companion object {
        fun refresh(ctx: Context) {
            try {
                val mgr = AppWidgetManager.getInstance(ctx)
                val ids = mgr.getAppWidgetIds(ComponentName(ctx, NextAlarmWidget::class.java))
                ids.forEach { mgr.updateAppWidget(it, build(ctx)) }
            } catch (_: Exception) {
            }
        }

        private fun build(ctx: Context): RemoteViews {
            val views = RemoteViews(ctx.packageName, R.layout.widget_next_alarm)
            val now = System.currentTimeMillis()
            val next = AlarmStore.load(ctx)
                .mapNotNull { a -> Scheduler.nextRing(a, now)?.let { a to it } }
                .minByOrNull { it.second }
            if (next == null) {
                views.setTextViewText(R.id.w_time, "No alarm")
                views.setTextViewText(R.id.w_sub, "Tap to set one")
            } else {
                val (a, at) = next
                views.setTextViewText(R.id.w_time, formatDateTime(at))
                views.setTextViewText(
                    R.id.w_sub,
                    "in ${formatDuration(at - now)} · wake-up ${a.targetLabel()} · ${a.profile.label}"
                )
            }
            val open = PendingIntent.getActivity(ctx, 1, Intent(ctx, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
            views.setOnClickPendingIntent(R.id.w_root, open)
            return views
        }
    }
}

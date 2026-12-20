package com.headunit.app

import android.app.Activity
import android.content.Intent
import android.content.pm.ResolveInfo
import android.graphics.drawable.Drawable
import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.BaseAdapter
import android.widget.GridView
import android.widget.ImageView
import android.widget.TextView

/**
 * App drawer. With EXTRA_PICK it becomes a picker for a home-screen tile:
 * the built-in actions are listed first, then every installed app.
 */
class AppsActivity : Activity() {

    private data class Entry(val key: String, val label: String, val icon: Drawable?)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val picking = intent.getBooleanExtra(EXTRA_PICK, false)

        val entries = mutableListOf<Entry>()
        if (picking) {
            fun b(key: String, label: String, icon: Int) = Entry(key, label, getDrawable(icon))
            entries += listOf(
                b("builtin:nav", "Navigate", R.drawable.ic_nav),
                b("builtin:music", "Music", R.drawable.ic_music),
                b("builtin:phone", "Phone", R.drawable.ic_phone),
                b("builtin:messages", "Messages", R.drawable.ic_message),
                b("builtin:home", "Go home", R.drawable.ic_home),
                b("builtin:voice", "Assistant", R.drawable.ic_mic),
                b("builtin:aa", "Android Auto", R.drawable.ic_car),
                b("", "(Empty)", R.drawable.ic_add),
            )
        }
        val launchables: List<ResolveInfo> = packageManager.queryIntentActivities(
            Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER), 0
        )
        entries += launchables
            .filter { it.activityInfo.packageName != packageName }
            .map { Entry(it.activityInfo.packageName, it.loadLabel(packageManager).toString(), it.loadIcon(packageManager)) }
            .distinctBy { it.key }
            .sortedBy { it.label.lowercase() }

        val grid = GridView(this).apply {
            numColumns = GridView.AUTO_FIT
            columnWidth = (150 * resources.displayMetrics.density).toInt()
            stretchMode = GridView.STRETCH_COLUMN_WIDTH
            setPadding(12, 12, 12, 12)
            setBackgroundColor(getColor(R.color.bg))
        }
        grid.adapter = object : BaseAdapter() {
            override fun getCount() = entries.size
            override fun getItem(p: Int) = entries[p]
            override fun getItemId(p: Int) = p.toLong()
            override fun getView(p: Int, convertView: View?, parent: ViewGroup): View {
                val v = convertView ?: LayoutInflater.from(this@AppsActivity).inflate(R.layout.app_item, parent, false)
                v.findViewById<ImageView>(R.id.appIcon).setImageDrawable(entries[p].icon)
                v.findViewById<TextView>(R.id.appLabel).text = entries[p].label
                return v
            }
        }
        grid.setOnItemClickListener { _, _, p, _ ->
            val e = entries[p]
            if (picking) {
                setResult(RESULT_OK, Intent().putExtra(EXTRA_PACKAGE, e.key))
            } else {
                packageManager.getLaunchIntentForPackage(e.key)?.let { startActivity(it) }
            }
            finish()
        }
        setContentView(grid)
    }

    companion object {
        const val EXTRA_PICK = "pick"
        const val EXTRA_PACKAGE = "package"
    }
}

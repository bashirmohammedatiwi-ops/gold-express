package com.dahabexpress.merchant

import android.content.Context
import android.os.Bundle
import android.os.CancellationSignal
import android.os.ParcelFileDescriptor
import android.print.PageRange
import android.print.PrintAttributes
import android.print.PrintDocumentAdapter
import android.print.PrintDocumentInfo
import android.print.PrintManager
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel
import java.io.FileOutputStream
import java.io.IOException

class MainActivity : FlutterActivity() {
    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "dahab/print")
            .setMethodCallHandler { call, result ->
                val name = call.argument<String>("name")
                val bytes = call.argument<ByteArray>("bytes")
                if (call.method != "pdf" || name == null || bytes == null) {
                    result.notImplemented()
                    return@setMethodCallHandler
                }
                try {
                    val printer = getSystemService(Context.PRINT_SERVICE) as PrintManager
                    printer.print(name, ReadyPdf(name, bytes), PrintAttributes.Builder().build())
                    result.success(null)
                } catch (failure: RuntimeException) {
                    result.error("no_printer", failure.message, null)
                }
            }
    }
}

/** ملف جاهز من السيرفر، يُعطى لنافذة الطباعة كما هو. مقاس الورق في الملف نفسه */
private class ReadyPdf(private val name: String, private val bytes: ByteArray) :
    PrintDocumentAdapter() {
    override fun onLayout(
        old: PrintAttributes?,
        new: PrintAttributes?,
        cancelled: CancellationSignal?,
        callback: LayoutResultCallback,
        extras: Bundle?,
    ) {
        if (cancelled?.isCanceled == true) return callback.onLayoutCancelled()
        val info =
            PrintDocumentInfo.Builder(name)
                .setContentType(PrintDocumentInfo.CONTENT_TYPE_DOCUMENT)
                .build()
        callback.onLayoutFinished(info, old != new)
    }

    override fun onWrite(
        pages: Array<out PageRange>?,
        target: ParcelFileDescriptor,
        cancelled: CancellationSignal?,
        callback: WriteResultCallback,
    ) {
        try {
            FileOutputStream(target.fileDescriptor).use { it.write(bytes) }
            callback.onWriteFinished(arrayOf(PageRange.ALL_PAGES))
        } catch (failure: IOException) {
            callback.onWriteFailed(failure.message)
        }
    }
}

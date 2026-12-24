package com.stockerp.billing;

import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.WebView;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

@CapacitorPlugin(name = "InvoicePrint")
public class InvoicePrintPlugin extends Plugin {

    private String sanitizePdfFilename(String raw) {
        String base = (raw == null || raw.trim().isEmpty()) ? "Invoice" : raw.trim();
        String safe = base.replaceAll("[^a-zA-Z0-9._-]", "_");
        if (!safe.toLowerCase().endsWith(".pdf")) {
            safe = safe + ".pdf";
        }
        return safe;
    }

    private String findInstalledWhatsAppPackage(PackageManager pm) {
        String[] candidates = new String[] { "com.whatsapp", "com.whatsapp.w4b" };
        for (String pkg : candidates) {
            try {
                pm.getPackageInfo(pkg, 0);
                return pkg;
            } catch (Exception ignored) {
                // Check next candidate
            }
        }
        return null;
    }

    private String normalizeWhatsAppDigits(String rawPhone) {
        if (rawPhone == null) return "";
        String digits = rawPhone.replaceAll("\\D", "");
        if (digits.length() == 10) {
            return "91" + digits;
        }
        if (digits.length() == 11 && digits.startsWith("0")) {
            return "91" + digits.substring(1);
        }
        return digits;
    }

    @PluginMethod
    public void print(PluginCall call) {
        final String jobName = call.getString("jobName", "Tax_Invoice");
        getActivity().runOnUiThread(() -> {
            try {
                WebView webView = getBridge().getWebView();
                PrintManager printManager = (PrintManager) getActivity().getSystemService(Context.PRINT_SERVICE);
                if (webView == null || printManager == null) {
                    call.reject("Print service unavailable on this device");
                    return;
                }
                PrintDocumentAdapter adapter = webView.createPrintDocumentAdapter(jobName);
                PrintAttributes attributes = new PrintAttributes.Builder()
                    .setMediaSize(PrintAttributes.MediaSize.ISO_A4)
                    .setColorMode(PrintAttributes.COLOR_MODE_COLOR)
                    .build();
                printManager.print(jobName, adapter, attributes);
                call.resolve();
            } catch (Exception ex) {
                call.reject("Failed to open print dialog: " + ex.getMessage());
            }
        });
    }

    @PluginMethod
    public void savePdf(PluginCall call) {
        final String safeName = sanitizePdfFilename(call.getString("filename", "Invoice.pdf"));
        final String base64Data = call.getString("base64Data", "");
        if (base64Data == null || base64Data.isEmpty()) {
            call.reject("Missing PDF data");
            return;
        }

        try {
            byte[] pdfBytes = Base64.decode(base64Data, Base64.DEFAULT);
            JSObject ret = new JSObject();

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentResolver resolver = getContext().getContentResolver();
                ContentValues values = new ContentValues();
                values.put(MediaStore.Downloads.DISPLAY_NAME, safeName);
                values.put(MediaStore.Downloads.MIME_TYPE, "application/pdf");
                values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/SidVaypar");
                values.put(MediaStore.Downloads.IS_PENDING, 1);

                Uri collection = MediaStore.Downloads.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY);
                Uri itemUri = resolver.insert(collection, values);
                if (itemUri == null) {
                    call.reject("Failed to create PDF entry in Downloads");
                    return;
                }

                try (OutputStream out = resolver.openOutputStream(itemUri)) {
                    if (out == null) {
                        call.reject("Failed to open output stream for PDF");
                        return;
                    }
                    out.write(pdfBytes);
                    out.flush();
                }

                values.clear();
                values.put(MediaStore.Downloads.IS_PENDING, 0);
                resolver.update(itemUri, values, null, null);

                ret.put("uri", itemUri.toString());
                ret.put("location", "Downloads/SidVaypar/" + safeName);
                call.resolve(ret);
                return;
            }

            File docsDir = getContext().getExternalFilesDir(Environment.DIRECTORY_DOCUMENTS);
            if (docsDir == null) {
                docsDir = getContext().getFilesDir();
            }
            if (!docsDir.exists()) {
                docsDir.mkdirs();
            }
            File outFile = new File(docsDir, safeName);
            try (FileOutputStream fos = new FileOutputStream(outFile)) {
                fos.write(pdfBytes);
                fos.flush();
            }

            ret.put("uri", Uri.fromFile(outFile).toString());
            ret.put("location", outFile.getAbsolutePath());
            call.resolve(ret);
        } catch (Exception ex) {
            call.reject("Failed to save PDF: " + ex.getMessage());
        }
    }

    @PluginMethod
    public void sharePdf(PluginCall call) {
        final String safeName = sanitizePdfFilename(call.getString("filename", "Invoice.pdf"));
        final String base64Data = call.getString("base64Data", "");
        final String text = call.getString("text", "");
        final String phone = call.getString("phone", "");
        final boolean preferWhatsApp = Boolean.TRUE.equals(call.getBoolean("preferWhatsApp", true));

        if (base64Data == null || base64Data.isEmpty()) {
            call.reject("Missing PDF data");
            return;
        }

        try {
            byte[] pdfBytes = Base64.decode(base64Data, Base64.DEFAULT);
            File cacheDir = getContext().getCacheDir();
            if (!cacheDir.exists()) {
                cacheDir.mkdirs();
            }
            File outFile = new File(cacheDir, safeName);
            try (FileOutputStream fos = new FileOutputStream(outFile)) {
                fos.write(pdfBytes);
                fos.flush();
            }

            Uri contentUri = FileProvider.getUriForFile(
                getContext(),
                getContext().getPackageName() + ".fileprovider",
                outFile
            );

            Intent intent = new Intent(Intent.ACTION_SEND);
            intent.setType("application/pdf");
            intent.putExtra(Intent.EXTRA_STREAM, contentUri);
            intent.setClipData(ClipData.newRawUri(safeName, contentUri));
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            if (text != null && !text.isEmpty()) {
                intent.putExtra(Intent.EXTRA_TEXT, text);
            }

            PackageManager pm = getContext().getPackageManager();
            String waPkg = preferWhatsApp ? findInstalledWhatsAppPackage(pm) : null;

            getActivity().runOnUiThread(() -> {
                try {
                    if (waPkg != null) {
                        Intent waIntent = new Intent(intent);
                        waIntent.setPackage(waPkg);
                        String digits = normalizeWhatsAppDigits(phone);
                        if (digits.length() >= 10) {
                            waIntent.putExtra("jid", digits + "@s.whatsapp.net");
                        }
                        try {
                            getActivity().startActivity(waIntent);
                            JSObject ret = new JSObject();
                            ret.put("target", "whatsapp");
                            call.resolve(ret);
                            return;
                        } catch (ActivityNotFoundException | SecurityException ex) {
                            // Retry targeting WhatsApp without direct JID if unsupported
                            waIntent.removeExtra("jid");
                            try {
                                getActivity().startActivity(waIntent);
                                JSObject ret = new JSObject();
                                ret.put("target", "whatsapp");
                                call.resolve(ret);
                                return;
                            } catch (Exception ignored) {
                                // Fall through to standard chooser
                            }
                        }
                    }

                    Intent chooser = Intent.createChooser(intent, "Share Invoice PDF");
                    chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    getActivity().startActivity(chooser);
                    JSObject ret = new JSObject();
                    ret.put("target", "chooser");
                    call.resolve(ret);
                } catch (Exception ex) {
                    call.reject("Unable to launch share sheet: " + ex.getMessage());
                }
            });
        } catch (Exception ex) {
            call.reject("Failed to share PDF: " + ex.getMessage());
        }
    }
}

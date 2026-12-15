package uz.ulugbek.osmon;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.hardware.GeomagneticField;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraManager;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.SizeF;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.InputStream;
import java.util.Locale;

public class MainActivity extends Activity implements SensorEventListener, LocationListener {

    private static final String HOST = "appassets.androidplatform.net";
    private static final String START_URL = "https://" + HOST + "/index.html";
    private static final int REQ = 7;

    private WebView web;
    private SensorManager sensors;
    private LocationManager locations;
    private boolean pageReady = false;
    private long lastSend = 0;
    private final float[] rot = new float[9];
    private float[] grav = null, geo = null;
    private boolean useRotVector = false;
    private Location lastLoc = null;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        Window w = getWindow();
        w.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON | WindowManager.LayoutParams.FLAG_FULLSCREEN);
        w.setStatusBarColor(Color.BLACK);
        w.setNavigationBarColor(Color.BLACK);

        web = new WebView(this);
        web.setBackgroundColor(Color.BLACK);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        web.addJavascriptInterface(new Bridge(), "Android");

        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                Uri u = req.getUrl();
                if (!HOST.equals(u.getHost())) return null;
                String path = u.getPath();
                if (path == null || path.equals("/")) path = "/index.html";
                try {
                    InputStream in = getAssets().open(path.substring(1));
                    return new WebResourceResponse(mime(path), "utf-8", in);
                } catch (Exception e) {
                    return null;
                }
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                return !HOST.equals(req.getUrl().getHost());
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                pageReady = true;
                if (lastLoc != null) sendLoc(lastLoc);
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(final PermissionRequest r) {
                runOnUiThread(() -> {
                    if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                        r.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
                    } else {
                        r.deny();
                    }
                });
            }
        });

        setContentView(web);
        web.setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);

        sensors = (SensorManager) getSystemService(Context.SENSOR_SERVICE);
        locations = (LocationManager) getSystemService(Context.LOCATION_SERVICE);

        if (needPerms()) {
            requestPermissions(new String[]{Manifest.permission.CAMERA,
                    Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION}, REQ);
        } else {
            web.loadUrl(START_URL);
            startLocation();
        }
    }

    private boolean needPerms() {
        return checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED
                || checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED;
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] p, int[] res) {
        super.onRequestPermissionsResult(code, p, res);
        web.loadUrl(START_URL);
        startLocation();
    }

    private static String mime(String p) {
        if (p.endsWith(".html")) return "text/html";
        if (p.endsWith(".js")) return "application/javascript";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".json")) return "application/json";
        return "application/octet-stream";
    }

    // ---------- Sensörler ----------
    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
        Sensor rv = sensors.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR);
        if (rv != null) {
            useRotVector = true;
            sensors.registerListener(this, rv, SensorManager.SENSOR_DELAY_GAME);
        } else {
            useRotVector = false;
            Sensor a = sensors.getDefaultSensor(Sensor.TYPE_ACCELEROMETER);
            Sensor m = sensors.getDefaultSensor(Sensor.TYPE_MAGNETIC_FIELD);
            if (a != null) sensors.registerListener(this, a, SensorManager.SENSOR_DELAY_GAME);
            if (m != null) sensors.registerListener(this, m, SensorManager.SENSOR_DELAY_GAME);
        }
    }

    @Override
    protected void onPause() {
        super.onPause();
        sensors.unregisterListener(this);
        if (web != null) web.onPause();
    }

    @Override
    public void onSensorChanged(SensorEvent e) {
        int t = e.sensor.getType();
        boolean ok = false;
        if (t == Sensor.TYPE_ROTATION_VECTOR) {
            SensorManager.getRotationMatrixFromVector(rot, e.values);
            ok = true;
        } else if (t == Sensor.TYPE_ACCELEROMETER) {
            grav = lowPass(e.values.clone(), grav);
        } else if (t == Sensor.TYPE_MAGNETIC_FIELD) {
            geo = lowPass(e.values.clone(), geo);
        }
        if (!useRotVector && grav != null && geo != null) {
            ok = SensorManager.getRotationMatrix(rot, null, grav, geo);
        }
        if (!ok || !pageReady) return;
        long now = System.currentTimeMillis();
        if (now - lastSend < 30) return;
        lastSend = now;
        StringBuilder sb = new StringBuilder("window.onRot&&onRot([");
        for (int i = 0; i < 9; i++) {
            if (i > 0) sb.append(',');
            sb.append(String.format(Locale.US, "%.5f", rot[i]));
        }
        sb.append("])");
        web.evaluateJavascript(sb.toString(), null);
    }

    private static float[] lowPass(float[] in, float[] out) {
        if (out == null) return in;
        for (int i = 0; i < in.length; i++) out[i] = out[i] + 0.15f * (in[i] - out[i]);
        return out;
    }

    @Override
    public void onAccuracyChanged(Sensor s, int a) { }

    // ---------- Konum ----------
    private void startLocation() {
        if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED
                && checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) != PackageManager.PERMISSION_GRANTED) return;
        try {
            for (String p : new String[]{LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER, LocationManager.PASSIVE_PROVIDER}) {
                Location l = locations.getLastKnownLocation(p);
                if (l != null && (lastLoc == null || l.getTime() > lastLoc.getTime())) lastLoc = l;
            }
            if (lastLoc != null) sendLoc(lastLoc);
            if (locations.isProviderEnabled(LocationManager.NETWORK_PROVIDER))
                locations.requestLocationUpdates(LocationManager.NETWORK_PROVIDER, 60000, 200, this);
            if (locations.isProviderEnabled(LocationManager.GPS_PROVIDER))
                locations.requestLocationUpdates(LocationManager.GPS_PROVIDER, 60000, 200, this);
        } catch (SecurityException ignored) { }
    }

    private void sendLoc(Location l) {
        lastLoc = l;
        if (!pageReady) return;
        GeomagneticField g = new GeomagneticField((float) l.getLatitude(), (float) l.getLongitude(),
                (float) l.getAltitude(), System.currentTimeMillis());
        String js = String.format(Locale.US, "window.onLoc&&onLoc(%.6f,%.6f,%.1f,%.3f)",
                l.getLatitude(), l.getLongitude(), l.getAltitude(), g.getDeclination());
        web.evaluateJavascript(js, null);
    }

    @Override
    public void onLocationChanged(Location l) { sendLoc(l); }

    @Override
    public void onProviderEnabled(String p) { }

    @Override
    public void onProviderDisabled(String p) { }

    @Override
    public void onStatusChanged(String p, int s, Bundle b) { }

    @Override
    protected void onDestroy() {
        try { locations.removeUpdates(this); } catch (Exception ignored) { }
        super.onDestroy();
    }

    // ---------- Kamera görüş açısı ----------
    class Bridge {
        @JavascriptInterface
        public String getFov() {
            try {
                CameraManager cm = (CameraManager) getSystemService(Context.CAMERA_SERVICE);
                for (String id : cm.getCameraIdList()) {
                    CameraCharacteristics c = cm.getCameraCharacteristics(id);
                    Integer f = c.get(CameraCharacteristics.LENS_FACING);
                    if (f == null || f != CameraCharacteristics.LENS_FACING_BACK) continue;
                    SizeF size = c.get(CameraCharacteristics.SENSOR_INFO_PHYSICAL_SIZE);
                    float[] fl = c.get(CameraCharacteristics.LENS_INFO_AVAILABLE_FOCAL_LENGTHS);
                    if (size == null || fl == null || fl.length == 0) continue;
                    float longSide = Math.max(size.getWidth(), size.getHeight());
                    float shortSide = Math.min(size.getWidth(), size.getHeight());
                    double lf = Math.toDegrees(2 * Math.atan(longSide / (2 * fl[0])));
                    double sf = Math.toDegrees(2 * Math.atan(shortSide / (2 * fl[0])));
                    return String.format(Locale.US, "{\"long\":%.2f,\"short\":%.2f}", lf, sf);
                }
            } catch (Exception ignored) { }
            return "";
        }
    }

    @Override
    public void onBackPressed() {
        web.evaluateJavascript("(function(){var p=document.querySelectorAll('.panel');var o=false;p.forEach(function(x){if(x.style.display==='block'){x.style.display='none';o=true;}});return o;})()",
                v -> { if (!"true".equals(v)) finish(); });
    }
}

package app.chainvote.campus;

import io.flutter.embedding.android.FlutterFragmentActivity;
import io.flutter.embedding.engine.FlutterEngine;
import io.flutter.plugin.common.MethodChannel;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;

public class MainActivity extends FlutterFragmentActivity {
    @Override public void configureFlutterEngine(FlutterEngine engine) {
        super.configureFlutterEngine(engine);
        new MethodChannel(engine.getDartExecutor().getBinaryMessenger(), "chainvote/crypto")
            .setMethodCallHandler((call, reply) -> {
                if (!call.method.equals("derive")) { reply.notImplemented(); return; }
                String pass = call.argument("input");
                byte[] salt = call.argument("salt");
                new Thread(() -> {
                    PBEKeySpec spec = new PBEKeySpec(pass.toCharArray(),salt,600000,256);
                    try {
                        byte[] key = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).getEncoded();
                        runOnUiThread(() -> reply.success(key));
                    } catch (Exception e) {
                        runOnUiThread(() -> reply.error("derive","无法验证账号",null));
                    } finally {spec.clearPassword();}
                }).start();
            });
    }
}

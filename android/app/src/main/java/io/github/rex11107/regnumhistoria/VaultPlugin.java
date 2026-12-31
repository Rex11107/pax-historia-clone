package io.github.rex11107.regnumhistoria;

import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * Cassaforte del dispositivo (blocco D5): cifra e decifra un testo con una chiave AES dell'Android Keystore. La chiave nasce dentro
 * il Keystore e non ne esce mai: chi copiasse i file dell'app, o un backup, troverebbe solo testo cifrato.
 */
@CapacitorPlugin(name = "Vault")
public class VaultPlugin extends Plugin {

    private static final String ALIAS = "regnum.vault.v1";
    private static final String STORE = "AndroidKeyStore";
    private static final String MODE = "AES/GCM/NoPadding";

    private SecretKey key(boolean create) throws Exception {
        KeyStore ks = KeyStore.getInstance(STORE);
        ks.load(null);
        SecretKey k = (SecretKey) ks.getKey(ALIAS, null);
        if (k != null || !create) return k;
        KeyGenerator g = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, STORE);
        g.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build());
        return g.generateKey();
    }

    @PluginMethod
    public void seal(PluginCall call) {
        try {
            Cipher c = Cipher.getInstance(MODE);
            c.init(Cipher.ENCRYPT_MODE, key(true)); // il vettore iniziale lo sceglie il Keystore, diverso ogni volta
            byte[] data = c.doFinal(call.getString("text", "").getBytes(StandardCharsets.UTF_8));
            JSObject r = new JSObject();
            r.put("iv", Base64.encodeToString(c.getIV(), Base64.NO_WRAP));
            r.put("data", Base64.encodeToString(data, Base64.NO_WRAP));
            call.resolve(r);
        } catch (Exception e) {
            call.reject("cassaforte non disponibile: " + e.getClass().getSimpleName());
        }
    }

    @PluginMethod
    public void open(PluginCall call) {
        try {
            SecretKey k = key(false);
            if (k == null) { call.reject("chiave del dispositivo assente"); return; }
            Cipher c = Cipher.getInstance(MODE);
            c.init(Cipher.DECRYPT_MODE, k, new GCMParameterSpec(128, Base64.decode(call.getString("iv", ""), Base64.NO_WRAP)));
            JSObject r = new JSObject();
            r.put("text", new String(c.doFinal(Base64.decode(call.getString("data", ""), Base64.NO_WRAP)), StandardCharsets.UTF_8));
            call.resolve(r);
        } catch (Exception e) {
            call.reject("testo non decifrabile: " + e.getClass().getSimpleName());
        }
    }
}

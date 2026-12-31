package io.github.rex11107.regnumhistoria;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(VaultPlugin.class); // prima di super: il ponte si crea lì
        super.onCreate(savedInstanceState);
    }
}

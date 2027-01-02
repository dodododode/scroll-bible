package io.github.dodododode.scrollbible;

import android.os.Bundle;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(ShareCardPlugin.class);
        super.onCreate(savedInstanceState);

        // 뒤로 가기: 열린 창이 있으면 그 창만 닫고, 없으면 원래대로 앱을 나감
        getOnBackPressedDispatcher().addCallback(
            this,
            new OnBackPressedCallback(true) {
                @Override
                public void handleOnBackPressed() {
                    if (getBridge() == null || getBridge().getWebView() == null) {
                        leave();
                        return;
                    }
                    getBridge()
                        .getWebView()
                        .evaluateJavascript("!!(window.appBack&&window.appBack())", (handled) -> {
                            if (!"true".equals(handled)) leave();
                        });
                }

                private void leave() {
                    setEnabled(false);
                    getOnBackPressedDispatcher().onBackPressed();
                    setEnabled(true);
                }
            }
        );
    }
}

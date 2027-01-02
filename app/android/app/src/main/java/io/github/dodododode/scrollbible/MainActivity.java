package io.github.dodododode.scrollbible;

import android.os.Bundle;
import android.os.SystemClock;
import androidx.activity.OnBackPressedCallback;
import androidx.core.content.ContextCompat;
import androidx.core.splashscreen.SplashScreen;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        SplashScreen splash = SplashScreen.installSplashScreen(this);
        registerPlugin(ShareCardPlugin.class);
        super.onCreate(savedInstanceState);

        // 켜는 화면과 앱 화면 사이에 빈 화면이 보이지 않게: 첫 화면이 준비될 때까지(길어도 2.5초) 봉투를 그대로 둠
        long limit = SystemClock.uptimeMillis() + 2500;
        splash.setKeepOnScreenCondition(() ->
            SystemClock.uptimeMillis() < limit &&
            getBridge() != null &&
            getBridge().getWebView() != null &&
            getBridge().getWebView().getProgress() < 100
        );
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().setBackgroundColor(ContextCompat.getColor(this, R.color.splash_bg));
        }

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

package cn.daimon.wxtest;
public final class Halt extends android.content.BroadcastReceiver {
    @Override public void onReceive(android.content.Context c,android.content.Intent i) {
        Session.end(c,"通过状态通知停止");
    }
}

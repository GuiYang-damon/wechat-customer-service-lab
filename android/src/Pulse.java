package cn.daimon.wxtest;
public final class Pulse extends android.app.job.JobService {
    @Override public boolean onStartJob(android.app.job.JobParameters p){
        if(Session.active(this)){
            if(!Session.noticePosted(this))Session.end(this,"状态通知已移除");
            else Session.note(this,Session.connected?"系统抽查 · 监听已连接":"系统抽查 · 监听未连接");
        }
        return false;
    }
    @Override public boolean onStopJob(android.app.job.JobParameters p){return false;}
}

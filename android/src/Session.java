package cn.daimon.wxtest;
import android.app.*;
import android.app.job.*;
import android.content.*;
import android.os.SystemClock;
import android.provider.Settings;
import java.text.SimpleDateFormat;
import java.util.*;

final class Session {
    static boolean connected;
    static final int NOTICE=44, JOB=45;
    static final String CHANNEL="visible-test-v1";
    static SharedPreferences p(Context c){return c.getSharedPreferences("probe_v1", Context.MODE_PRIVATE);}
    static int boot(Context c){return Settings.Global.getInt(c.getContentResolver(),Settings.Global.BOOT_COUNT,-1);}
    static NotificationManager nm(Context c){return c.getSystemService(NotificationManager.class);}
    static void channel(Context c) {
        nm(c).createNotificationChannel(new NotificationChannel(CHANNEL,"正在进行的收发测试",NotificationManager.IMPORTANCE_LOW));
    }
    static boolean visible(Context c) {
        NotificationChannel ch=nm(c).getNotificationChannel(CHANNEL);
        return nm(c).areNotificationsEnabled() && ch!=null && ch.getImportance()!=NotificationManager.IMPORTANCE_NONE;
    }
    static boolean granted(Context c) {
        return nm(c).isNotificationListenerAccessGranted(new ComponentName(c,Listener.class));
    }
    static String time(long ms){return new SimpleDateFormat("MM-dd HH:mm:ss",Locale.ROOT).format(new Date(ms));}
    static void note(Context c,String msg){
        SharedPreferences p=p(c);
        String log=p.getString("log","");
        if(log.length()>48000)log=log.substring(log.indexOf('\n',12000)+1);
        p.edit().putString("log",log+time(System.currentTimeMillis())+"  "+msg+"\n").apply();
    }
    static void end(Context c,String reason){
        if(p(c).getBoolean("active",false)){
            p(c).edit().putBoolean("active",false).remove("alias").apply();
            note(c,"结束 · "+reason);
        }
        nm(c).cancel(NOTICE);
        c.getSystemService(JobScheduler.class).cancel(JOB);
    }
    static boolean active(Context c){
        SharedPreferences s=p(c);
        if(!s.getBoolean("active",false))return false;
        if(!Guard.inTime(System.currentTimeMillis(),s.getLong("begin",0),SystemClock.elapsedRealtime(),
                s.getLong("baseline",0),boot(c),s.getInt("boot",-2))){
            end(c,"达到时限、重启或时钟异常");return false;
        }
        if(!visible(c)||!granted(c)){
            end(c,"已停止授权或关闭状态通知");return false;
        }
        return true;
    }
    static void show(Context c){
        SharedPreferences s=p(c);
        int flags=PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT;
        PendingIntent open=PendingIntent.getActivity(c,0,new Intent(c,Console.class),flags);
        PendingIntent stop=PendingIntent.getBroadcast(c,1,new Intent(c,Halt.class),flags);
        Notification n=new Notification.Builder(c,CHANNEL)
            .setSmallIcon(android.R.drawable.stat_notify_sync)
            .setContentTitle("微信测试进行中 · "+Guard.NAMES[s.getInt("mode",0)])
            .setContentText("仅测试码 · "+time(s.getLong("begin",0)+Guard.DAY)+" 前有效")
            .setOngoing(true).setOnlyAlertOnce(true).setVisibility(Notification.VISIBILITY_PUBLIC)
            .setTimeoutAfter(Math.max(1000,s.getLong("begin",0)+Guard.DAY-System.currentTimeMillis()))
            .setContentIntent(open).addAction(new Notification.Action.Builder((android.graphics.drawable.Icon)null,"立即停止",stop).build()).build();
        nm(c).notify(NOTICE,n);
    }
    static boolean noticePosted(Context c){
        for(android.service.notification.StatusBarNotification s:nm(c).getActiveNotifications())
            if(s.getId()==NOTICE)return true;
        return false;
    }
    static boolean start(Context c,String alias,String id,int mode){
        if(!connected||!visible(c)||!granted(c)||active(c)||!Guard.validContact(alias)||!Guard.validId(id)||mode<0||mode>2)return false;
        if(!p(c).edit().clear().putBoolean("active",true).putLong("begin",System.currentTimeMillis())
            .putInt("boot",boot(c)).putLong("baseline",SystemClock.elapsedRealtime()).putInt("mode",mode)
            .putString("alias",alias).putString("id",id).commit())return false;
        try{
            show(c);
            note(c,"开始 · "+Guard.NAMES[mode]+" · 最长 24 小时");
            int job=c.getSystemService(JobScheduler.class).schedule(new JobInfo.Builder(JOB,new ComponentName(c,Pulse.class))
                    .setPeriodic(1800000L).build());
            if(job!=JobScheduler.RESULT_SUCCESS)note(c,"系统未安排抽查，需手动核对");
            return true;
        } catch(RuntimeException ex){end(c,"状态通知或任务不可用");return false;}
    }
    static String stats(Context c){
        SharedPreferences s=p(c);
        return "微信通知事件 "+s.getInt("posts",0)+"  ·  测试码 "+s.getInt("matches",0)+"\n"+
            "无可用回复入口 "+s.getInt("missing",0)+"  ·  提交 "+s.getInt("submitted",0)+"\n"+
            "本机收到 OK "+s.getInt("ack",0)+"  ·  重复码 "+s.getInt("dup",0);
    }
    static void count(Context c,String name){
        SharedPreferences s=p(c);
        s.edit().putInt(name,s.getInt(name,0)+1).apply();
    }
    static String report(Context c){
        SharedPreferences s=p(c);
        return "微信收发测试 / 仅测试码，无聊天原文\n"+Guard.NAMES[s.getInt("mode",0)]+" · "+s.getString("id","未启动")
                +"\n"+stats(c)+"\n提交不代表收件，须对照另一端 OK 与序号。\n"+s.getString("log","");
    }
}

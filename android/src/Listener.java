package cn.daimon.wxtest;
import android.app.*;
import android.os.Build;
import android.os.Bundle;
import android.content.Intent;
import android.content.SharedPreferences;
import android.service.notification.*;
import java.util.*;

public final class Listener extends NotificationListenerService {
    @Override public void onListenerConnected(){
        super.onListenerConnected();Session.connected=true;
        if(Session.active(this)) Session.note(this,"监听服务已连接");
    }
    @Override public void onListenerDisconnected(){
        Session.connected=false;
        if(Session.p(this).getBoolean("active",false))Session.note(this,"监听服务断开 · 可能漏测");
        super.onListenerDisconnected();
    }
    @Override public void onDestroy(){Session.connected=false;super.onDestroy();}
    static String text(Bundle b,String key){
        CharSequence cs=b.getCharSequence(key);
        return cs==null||cs.length()>120 ? "" : cs.toString();
    }
    private static List<Notification.Action> replies(Notification n){
        List<Notification.Action> matches=new ArrayList<>();
        if(n.actions==null)return matches;
        for(Notification.Action a:n.actions){
            if(a==null||a.actionIntent==null||!Guard.WX.equals(a.actionIntent.getCreatorPackage())) continue;
            if(Build.VERSION.SDK_INT>=31 && (a.isAuthenticationRequired()||a.actionIntent.isImmutable()))continue;
            RemoteInput[] inputs=a.getRemoteInputs();
            if(inputs==null||inputs.length!=1||!inputs[0].getAllowFreeFormInput())continue;
            String title=String.valueOf(a.title).trim();
            int semantic=a.getSemanticAction();
            if(semantic==Notification.Action.SEMANTIC_ACTION_REPLY ||
               (semantic==Notification.Action.SEMANTIC_ACTION_NONE && ("回复".equals(title)||"回覆".equals(title)||"Reply".equalsIgnoreCase(title))))
                matches.add(a);
        }
        return matches;
    }
    @Override public void onNotificationPosted(StatusBarNotification sbn) {
        if(sbn==null||!Guard.WX.equals(sbn.getPackageName())||!Session.connected)return;
        try{handle(sbn);}catch(RuntimeException e){
            if(Session.p(this).getBoolean("active",false))Session.note(this,"通知无法解析 · 未自动重试");
        }
    }
    private void handle(StatusBarNotification sbn){
        if(!Session.active(this))return;
        if(!Session.noticePosted(this)){Session.end(this,"状态通知已移除");return;}
        SharedPreferences s=Session.p(this);
        if(sbn.getPostTime()<s.getLong("begin",Long.MAX_VALUE))return;
        Session.count(this,"posts");
        Notification n=sbn.getNotification();
        if(n==null||n.extras==null)return;
        int mode=s.getInt("mode",0);
        String id=s.getString("id","");
        int seq=Guard.parse(mode,id,text(n.extras,Notification.EXTRA_TEXT));
        if(seq==0)return;
        boolean group=(n.flags & Notification.FLAG_GROUP_SUMMARY)!=0
            || n.extras.getBoolean(Notification.EXTRA_IS_GROUP_CONVERSATION,false)
            || n.extras.getCharSequence(Notification.EXTRA_CONVERSATION_TITLE)!=null
            || n.extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES)!=null;
        if(!Guard.eligible(sbn.getPackageName(),s.getString("alias",""),text(n.extras,Notification.EXTRA_TITLE),
                group,System.currentTimeMillis()-sbn.getPostTime())){
            Session.note(this,"#"+seq+" 标题不符、汇总、群聊或过期 · 已跳过");return;
        }
        String dedup="used"+seq;
        if(s.contains(dedup)){Session.count(this,"dup");return;}
        // Commit once before submission. A crash or unknown result must not cause another send.
        if(!s.edit().putBoolean(dedup,true).commit()){
            Session.end(this,"存储失败");return;
        }
        Session.count(this,"matches");
        if(mode==Guard.OBSERVER){
            Session.count(this,"ack");Session.note(this,"#"+seq+" 本机观察到对端 OK 通知");return;
        }
        List<Notification.Action> candidates=replies(n);
        if(candidates.size()!=1){
            Session.count(this,"missing");
            Session.note(this,"#"+seq+" 码已收到 · "+(candidates.isEmpty()?"无可用原生回复入口":"多个入口，跳过"));
            return;
        }
        Session.note(this,"#"+seq+" 码已收到 · 发现原生回复入口");
        if(!Guard.allowDispatch(mode,true,false,candidates.size(),Session.active(this)&&Session.noticePosted(this)))return;
        Notification.Action a=candidates.get(0);
        RemoteInput[] inputs=a.getRemoteInputs();
        Bundle out=new Bundle();out.putCharSequence(inputs[0].getResultKey(),Guard.marker(id,seq,true));
        Intent result=new Intent();RemoteInput.addResultsToIntent(inputs,result,out);
        try{
            a.actionIntent.send(this,0,result);
            Session.count(this,"submitted");
            Session.note(this,"#"+seq+" 已提交给系统 · 待对端核实");
        }catch(PendingIntent.CanceledException|RuntimeException ex){
            Session.note(this,"#"+seq+" 系统未确认提交 · 不重试");
        }
    }
}

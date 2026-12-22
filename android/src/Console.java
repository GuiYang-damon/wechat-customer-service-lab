package cn.daimon.wxtest;
import android.app.*;
import android.content.*;
import android.graphics.*;
import android.os.*;
import android.provider.Settings;
import android.text.InputType;
import android.view.*;
import android.widget.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.Locale;

public final class Console extends Activity {
    LinearLayout main;
    TextView status,counts,log,guide;
    EditText target,code;
    RadioGroup roles;
    Button begin,stop;
    final Handler timer=new Handler(Looper.getMainLooper());
    final Runnable ticker=new Runnable(){public void run(){update();timer.postDelayed(this,1600);}};
    int d(int v){return (int)(v*getResources().getDisplayMetrics().density);}
    <T extends View> T add(T v){
        LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(-1,-2);p.bottomMargin=d(9);main.addView(v,p);return v;
    }
    TextView label(String s,int size){
        TextView v=new TextView(this);v.setText(s);v.setTextColor(Color.rgb(22,49,57));v.setTextSize(size);
        v.setLineSpacing(d(3),1);return add(v);
    }
    Button button(String text,View.OnClickListener tap){
        Button b=new Button(this);b.setText(text);b.setAllCaps(false);b.setTextColor(Color.rgb(0,95,75));b.setOnClickListener(tap);return add(b);
    }
    EditText field(String hint){
        EditText edit=new EditText(this);edit.setHint(hint);edit.setSingleLine(true);
        edit.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        edit.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO);edit.setSaveEnabled(false);
        return add(edit);
    }
    void info(String t){Toast.makeText(this,t,Toast.LENGTH_LONG).show();}
    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        Session.channel(this);
        ScrollView scroll=new ScrollView(this);
        main=new LinearLayout(this);main.setOrientation(LinearLayout.VERTICAL);
        main.setBackgroundColor(Color.rgb(246,250,249));
        scroll.addView(main);
        scroll.setOnApplyWindowInsetsListener((v,i)->{
            v.setPadding(i.getSystemWindowInsetLeft(),i.getSystemWindowInsetTop(),i.getSystemWindowInsetRight(),i.getSystemWindowInsetBottom());
            return i;
        });
        main.setPadding(d(20),d(24),d(20),d(32));
        setContentView(scroll);
        label("个人微信 · 收发测试",24).setTypeface(Typeface.DEFAULT_BOLD);
        label("仅限双方同意的专用测试号，单个独立私聊。请勿用于主号、群聊或营销。无需微信密码。本工具与腾讯无关联。",14);
        status=label("",16);
        label("1    检查权限",18).setTypeface(Typeface.DEFAULT_BOLD);
        label("系统通知使用权范围较大。仅测试期间匹配微信测试码，不保存聊天正文，不联网。请在结束后撤销权限。",14);
        button("允许本工具显示测试状态",v->{
            if(Build.VERSION.SDK_INT>=33&&checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)!=android.content.pm.PackageManager.PERMISSION_GRANTED)
                requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS},10);
            else startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE,getPackageName()));
        });
        button("打开系统通知使用权设置",v->{
            try{startActivity(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS));}catch(Exception ignored){info("请在系统设置中查看通知使用权");}
        });
        label("2    设置一次测试",18).setTypeface(Typeface.DEFAULT_BOLD);
        label("对端请用唯一的测试备注，必须等于系统通知标题。不要填真实姓名。系统可能隐藏通知，或不提供快捷回复。",14);
        target=field("对端测试备注，例如 测试甲");
        code=field("6 个大写英文字母");
        SharedPreferences s=Session.p(this);
        boolean live=Session.active(this);
        if(live) target.setText(s.getString("alias",""));
        code.setText(live?s.getString("id",""):Guard.code());
        roles=add(new RadioGroup(this));
        for(int i=0;i<Guard.NAMES.length;i++){
            RadioButton b=new RadioButton(this);b.setText(Guard.NAMES[i]);b.setId(111+i);roles.addView(b);
        }
        roles.check(111+(live?s.getInt("mode",0):0));
        label("每个编号仅处理一次。工作机仅对匹配通知的唯一原生回复按钮提交固定 OK。系统提交不代表对方收到。最长 24 小时。",14);
        begin=button("检查并开始",v->confirmSession());
        begin.setBackgroundTintList(android.content.res.ColorStateList.valueOf(Color.rgb(0,111,89)));begin.setTextColor(Color.WHITE);
        stop=button("停止本轮",v->{Session.end(this,"用户停止");target.setText("");code.setText(Guard.code());update();});
        guide=label("",15);guide.setTextIsSelectable(true);
        label("3    核对记录",18).setTypeface(Typeface.DEFAULT_BOLD);
        counts=label("",16);
        button("保存本轮 TXT 到自选位置",v->{
            try{startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                .setType("text/plain").putExtra(Intent.EXTRA_TITLE,"probe-"+System.currentTimeMillis()+".txt"),14);}
            catch(Exception e){info("未找到保存工具");}
        });
        log=label("",13);log.setTextIsSelectable(true);
        label("系统约每 30 分钟安排一次连接抽查，休眠时可能延后。抽查不会产生微信消息。运行时间不保证每条都送达。",13);
    }
    void confirmSession(){
        if(!Session.visible(this)||!Session.connected){info("先确认状态通知可见、通知监听服务已连接");return;}
        String a=target.getText().toString().trim(),id=code.getText().toString().trim().toUpperCase(Locale.ROOT);
        int m=roles.getCheckedRadioButtonId()-111;
        if(!Guard.validContact(a)||!Guard.validId(id)||m<0){info("请填唯一测试备注（2～48 字）、6 位英文字母，并选择测试模式");return;}
        new AlertDialog.Builder(this).setTitle(Guard.NAMES[m])
         .setMessage("已取得双方测试许可。仅处理标题为「"+a+"」的编号，最多 096。"+
           (m==Guard.REPLY?"本轮会尝试自动提交固定 OK 回执，存在账号使用风险。":"本轮只观测，不回复。")+
           "\n开始新一轮会替换上一轮本机日志，请先导出。")
         .setNegativeButton("取消",null).setPositiveButton("确认开始",(dialog,k)->{
            if(!Session.start(this,a,id,m))info("未启动。请核对通知授权和系统连接。");
            update();
         }).show();
    }
    void update(){
        boolean on=Session.active(this);SharedPreferences s=Session.p(this);
        status.setText((Session.connected?"监听已连接":"监听未连接")+"  ·  "+(Session.visible(this)?"状态通知已允许":"需允许状态通知")+
            "\n"+(on?"测试中 · 最晚 "+Session.time(s.getLong("begin",0)+Guard.DAY)+" 停止":"未运行"));
        target.setEnabled(!on);code.setEnabled(!on);
        for(int i=0;i<roles.getChildCount();i++)roles.getChildAt(i).setEnabled(!on);
        begin.setEnabled(!on);stop.setEnabled(on);
        String id=s.getString("id","");
        guide.setText(on?"测试者在原私聊发 "+Guard.marker(id,1,false)+"，后续改用 002 至 096。回执格式 "+Guard.marker(id,1,true)+"。请按序号核对两端。":"目前不接收测试码。请先保存需要保留的上轮日志。");
        counts.setText(Session.stats(this));
        String t=s.getString("log","");
        log.setText(t.length()>2000?"…"+t.substring(t.length()-2000):t);
    }
    @Override protected void onResume(){super.onResume();timer.post(ticker);}
    @Override protected void onPause(){timer.removeCallbacks(ticker);super.onPause();}
    @Override protected void onActivityResult(int code,int result,Intent data){
        super.onActivityResult(code,result,data);
        if(code==14&&result==RESULT_OK&&data!=null&&data.getData()!=null){
            try(OutputStream out=getContentResolver().openOutputStream(data.getData())){
                if(out==null)throw new IOException();
                out.write(Session.report(this).getBytes(StandardCharsets.UTF_8));
                info("记录已保存");
            }catch(Exception ex){info("保存失败，请重试");}
        }
    }
}

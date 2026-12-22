package cn.daimon.wxtest;
public final class GuardCheck {
    static int n;
    static void expect(boolean yes,String test) {n++;if(!yes)throw new AssertionError(test);}
    public static void main(String[] argv){
        final String id="APPLER",alias="测试甲";
        expect(Guard.parse(Guard.REPLY,id,"WX-APPLER-001")==1,"test");
        expect(Guard.parse(Guard.WATCH,id,"WX-APPLER-096")==96,"limit");
        expect(Guard.parse(Guard.REPLY,id,"OK-APPLER-001")==0,"no echo loop");
        expect(Guard.parse(Guard.OBSERVER,id,"OK-APPLER-001")==1,"ack");
        expect(Guard.parse(Guard.OBSERVER,id,"WX-APPLER-001")==0,"observer only");
        expect(Guard.parse(Guard.REPLY,id,"WX-APPLER-000")==0,"lower");
        expect(Guard.parse(Guard.REPLY,id,"WX-APPLER-097")==0,"upper");
        expect(Guard.parse(Guard.REPLY,id,"普通聊天")==0,"other");
        expect(Guard.parse(Guard.REPLY,id,"WX-APPLEA-001")==0,"wrong session");
        expect(Guard.parse(Guard.REPLY,id,"WX-APPLER-001 更多内容")==0,"exact");
        expect(Guard.eligible(Guard.WX,alias,alias,false,3300),"matched");
        expect(!Guard.eligible("other",alias,alias,false,200),"package");
        expect(!Guard.eligible(Guard.WX,alias,"测试乙",false,200),"sender");
        expect(!Guard.eligible(Guard.WX,alias,alias,true,200),"group");
        expect(!Guard.eligible(Guard.WX,alias,alias,false,61000),"stale");
        expect(!Guard.eligible(Guard.WX,"微信","微信",false,1),"generic");
        expect(!Guard.allowDispatch(0,true,false,1,true),"default");
        expect(!Guard.allowDispatch(1,false,false,1,true),"unchecked");
        expect(!Guard.allowDispatch(1,true,false,0,true),"missing action");
        expect(!Guard.allowDispatch(1,true,false,2,true),"ambiguous");
        expect(!Guard.allowDispatch(1,true,true,1,true),"repeated");
        expect(!Guard.allowDispatch(1,true,false,1,false),"no status");
        expect(Guard.allowDispatch(1,true,false,1,true),"explicit test");
        expect(!Guard.allowDispatch(2,true,false,1,true),"observer");
        expect(Guard.inTime(100,1,100,1,0,0),"open");
        expect(!Guard.inTime(Guard.DAY+1,1,100,1,0,0),"24h");
        expect(!Guard.inTime(100,1,Guard.DAY+1,1,0,0),"monotonic");
        expect(!Guard.inTime(100,1,100,1,1,0),"restart");
        expect(!Guard.inTime(1,100,100,1,0,0),"negative");
        expect(Guard.validId(Guard.code()),"generated code");
        System.out.println("PASS "+n+" Android policy checks (local JVM only)");
    }
}

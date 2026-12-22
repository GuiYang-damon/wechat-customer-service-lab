package cn.daimon.wxtest;

import java.util.Locale;
import java.security.SecureRandom;

final class Guard {
    static final long DAY = 86400000L;
    static final String WX = "com.tencent.mm";
    static final int WATCH = 0, REPLY = 1, OBSERVER = 2;
    static final String[] NAMES = {"只测接收", "工作机 · 固定回执", "对端 · 只核对 OK"};
    static boolean inTime(long now, long start, long uptime, long baseline, int boot, int previousBoot) {
        return start > 0 && boot == previousBoot && now >= start && now-start < DAY
                && uptime >= baseline && uptime-baseline < DAY;
    }
    static String code() {
        SecureRandom r = new SecureRandom();
        String alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ";
        StringBuilder b = new StringBuilder();
        for(int i=0;i<6;i++) b.append(alphabet.charAt(r.nextInt(alphabet.length())));
        return b.toString();
    }
    static boolean validId(String s) {return s!=null && s.matches("[A-Z]{6}");}
    static boolean validContact(String s) {
        if(s==null || s.trim().length()<2 || s.length()>48 || s.contains("\n")) return false;
        return !s.equalsIgnoreCase("WeChat") && !s.equals("微信") && !s.equals("文件传输助手")
                && !s.matches(".*[（(][0-9]+[)）].*");
    }
    static String marker(String id, int seq, boolean ack){
        return String.format(Locale.ROOT,"%s-%s-%03d",ack?"OK":"WX",id,seq);
    }
    static int parse(int mode,String id,String body){
        if(!validId(id)||body==null||!body.matches("(WX|OK)-[A-Z]{6}-[0-9]{3}"))return 0;
        int seq=Integer.parseInt(body.substring(body.length()-3));
        if(seq<1||seq>96)return 0;
        return body.equals(marker(id,seq,mode==OBSERVER)) ? seq : 0;
    }
    static boolean eligible(String pkg, String required, String title, boolean grouped, long age){
        return WX.equals(pkg)&&validContact(required)&&required.equals(title)&&!grouped&&age>=0&&age<=60000L;
    }
    static boolean allowDispatch(int mode, boolean match, boolean seen, int replies, boolean visible) {
        return mode==REPLY && match && !seen && replies==1 && visible;
    }
}

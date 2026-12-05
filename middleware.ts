import {createServerClient, type CookieOptions} from "@supabase/ssr";
import {NextResponse,type NextRequest} from "next/server";
import {ACCESS_FIELDS,adminRole,canUseChatbot} from "@/lib/access";
import {PRIVACY_POLICY_VERSION} from "@/lib/privacy";

export async function middleware(request:NextRequest){
  let response=NextResponse.next({request});
  const supabase=createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{
    cookies:{
      getAll(){return request.cookies.getAll();},
      setAll(values:{name:string;value:string;options:CookieOptions}[]){
        values.forEach(({name,value})=>request.cookies.set(name,value));
        response=NextResponse.next({request});
        values.forEach(({name,value,options})=>response.cookies.set(name,value,options));
      }
    }
  });
  function finish(result:NextResponse){response.cookies.getAll().forEach(c=>result.cookies.set(c));return result;}
  const path=request.nextUrl.pathname;
  const api=path.startsWith("/api/");
  function deny(destination:string,status:number,message:string){
    if(api)return finish(NextResponse.json({error:message},{status,headers:{"Cache-Control":"no-store"}}));
    const url=request.nextUrl.clone();url.pathname=destination;url.search="";
    return finish(NextResponse.redirect(url));
  }
  const {data:auth}=await supabase.auth.getUser(); const user=auth.user;
  const publicPath=path==="/login"||path==="/signup"||path==="/privacy"||path.startsWith("/auth/");
  if(!user)return publicPath?response:deny("/login",401,"로그인이 필요합니다.");
  if(path.startsWith("/auth/"))return response;
  if(!user.email?.toLowerCase().endsWith("@snu.ac.kr")){
    await supabase.auth.signOut(); return deny("/login",403,"서울대 계정으로 로그인해주세요.");
  }
  const {data:profile,error}=await supabase.from("profiles").select(`${ACCESS_FIELDS}, privacy_policy_version`).eq("id",user.id).maybeSingle();
  if(error)return api?deny("/access-denied",503,"권한 정보를 확인하지 못했습니다."):finish(new NextResponse("권한 정보를 확인하지 못했습니다. 잠시 후 다시 시도해주세요.",{status:503,headers:{"Content-Type":"text/plain; charset=utf-8"}}));
  
  if(!profile)return path==="/complete-profile"?response:deny("/complete-profile",403,"가입 정보를 입력해주세요.");
  if(profile.privacy_policy_version!==PRIVACY_POLICY_VERSION)
    return path==="/privacy-consent"||path==="/privacy"?response:deny("/privacy-consent",403,"개인정보 처리방침 동의가 필요합니다.");
  if(path==="/privacy-consent")return deny(profile.status==="approved"?"/":"/pending",403,"");
  if(profile.status!=="approved")return path==="/pending"||publicPath?response:deny("/pending",403,"가입 승인이 필요합니다.");
  if(publicPath||path==="/pending"||path==="/complete-profile")return deny("/",403,"");
  if((path==="/admin"||path.startsWith("/admin/")||path.startsWith("/api/admin/"))&&!adminRole(profile))return deny("/",403,"관리자만 접근할 수 있습니다.");
  return response;

}
export const config={matcher:["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|svg|webp|ico|woff2)$).*)"]};

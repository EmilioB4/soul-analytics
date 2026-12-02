import "./globals.css";
import "./mobile.css";
import "./refresh.css";
import type {Viewport} from "next";
export const viewport:Viewport={width:"device-width",initialScale:1,viewportFit:"cover",themeColor:"#090b12"};
export const metadata={title:"Soul Analytics",description:"Private live-selling analytics",appleWebApp:{capable:true,title:"Soul Analytics",statusBarStyle:"default"},icons:{apple:"/icon.png"}};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="en"><head><link rel="manifest" href="/manifest.webmanifest"/></head><body>{children}</body></html>}

"""Build both versions: docs/ is the Home Screen app, artifact/index.html is the claude.ai page."""
import hashlib,json,os,re
SRI={"pdf.min.js": "sha512-q+4liFwdPC/bNdhUpZx6aXDx/h77yEQtn4I1slHydcbZK34nLaR3cAeYSJshoxIOq3mjEf7xJE8YWIUHMn+oCQ==", "pdf.worker.min.js": "sha512-BbrZ76UNZq5BhH7LL7pn9A4TKQpQeNCHOo65/akfelcIBbcVvYWOFQKPXIrykE3qZxYjmDX573oa4Ywsc7rpTw=="}
os.chdir(os.path.dirname(os.path.abspath(__file__)))
read=lambda p:open('src/'+p,encoding='utf-8').read()
def swap(s,a,b):
    assert s.count(a)==1,(s.count(a),a); return s.replace(a,b)
svg=re.sub(r'>\s+<','><',re.sub(r'(\d+\.\d{2})\d+',r'\1',read('demo.svg')))
page=read('shell.html').replace('@@SVG@@',svg).replace('@@JS@@',read('detect.js')+read('app.js'))
os.makedirs('artifact',exist_ok=True);open('artifact/index.html','w',encoding='utf-8').write(page)
CDN='https://cdnjs.cloudflare.com'
csp=f"default-src 'none'; script-src 'self' 'unsafe-inline' {CDN}; worker-src 'self' blob:; style-src 'unsafe-inline'; img-src 'self' blob: data:; font-src blob: data:; connect-src 'self' {CDN}; manifest-src 'self'; base-uri 'none'; form-action 'none'"
head=f'''<meta http-equiv="Content-Security-Policy" content="{csp}">
<link rel="manifest" href="manifest.webmanifest"><link rel="apple-touch-icon" href="icon-180.png"><link rel="icon" href="icon-192.png">
<meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent"><meta name="apple-mobile-web-app-title" content="Big Score">
<meta name="theme-color" content="#000000"><meta name="robots" content="noindex"><meta name="referrer" content="no-referrer">
<script>window.HOME={{sri:{json.dumps(SRI["pdf.worker.min.js"])}}}</script>'''
home=re.sub(r'<meta name="claude:search"[^>]*>\n','',page)
home=swap(home,'<meta charset="utf-8">','<meta charset="utf-8">\n'+head)
home=swap(home,'content="width=device-width,initial-scale=1"','content="width=device-width,initial-scale=1,viewport-fit=cover"')
home=swap(home,'</style></head>','body{padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) 0 env(safe-area-inset-left,0px)}.sheet{padding-top:calc(16px + env(safe-area-inset-top,0px))}\n#hint{display:flex;gap:12px;align-items:center;padding:10px 16px;background:#0a4fd6;color:#fff;font-weight:600}#hint span{flex:1}</style></head>')
home=swap(home,'<body class="play">\n<input id="file"','<body class="play">\n<div id="hint" hidden><span>For full screen every time: in Safari tap Share, choose Add to Home Screen, then open it from the new icon.<span id="offline"></span></span><button id="hintX">Got it</button></div>\n<input id="file"')
home=swap(home,'pdf.min.js"></script>',f'pdf.min.js" integrity="{SRI["pdf.min.js"]}" crossorigin="anonymous"></script>')
home=swap(home,'in this iPad’s browser and is never uploaded. Clearing browser data deletes it too','on this iPad and is never uploaded. Deleting the Home Screen icon deletes it too')
manifest=json.dumps({"name":"Big Score","short_name":"Big Score","lang":"en","start_url":"./","scope":"./","id":"./","display":"fullscreen","display_override":["fullscreen","standalone"],"background_color":"#000000","theme_color":"#000000","icons":[{"src":"icon-192.png","sizes":"192x192","type":"image/png"},{"src":"icon-512.png","sizes":"512x512","type":"image/png","purpose":"any"},{"src":"icon-512.png","sizes":"512x512","type":"image/png","purpose":"maskable"}]},ensure_ascii=False)
v='score-'+hashlib.sha256((home+manifest+read('sw.js')).encode()).hexdigest()[:12]
for n,t in(('index.html',home),('manifest.webmanifest',manifest),('sw.js',swap(read('sw.js'),'@@VERSION@@',v)),('.nojekyll','')):open('docs/'+n,'w',encoding='utf-8').write(t)
print(v,len(home))

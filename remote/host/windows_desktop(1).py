"""Interactive Windows desktop only. Does not elevate, install a service, or run at startup."""
import ctypes, io, sys
from ctypes import wintypes as w
from PIL import ImageGrab
if sys.platform!="win32": raise RuntimeError("Windows 10/11 required")
user=ctypes.WinDLL("user32",use_last_error=True)
try: user.SetProcessDpiAwarenessContext(ctypes.c_void_p(-4))
except Exception:
    try:user.SetProcessDPIAware()
    except Exception:pass
ULONG_PTR=ctypes.c_size_t
class MOUSEINPUT(ctypes.Structure):
    _fields_=[("dx",w.LONG),("dy",w.LONG),("mouseData",w.DWORD),("dwFlags",w.DWORD),("time",w.DWORD),("dwExtraInfo",ULONG_PTR)]
class KEYBDINPUT(ctypes.Structure):
    _fields_=[("wVk",w.WORD),("wScan",w.WORD),("dwFlags",w.DWORD),("time",w.DWORD),("dwExtraInfo",ULONG_PTR)]
class HARDWAREINPUT(ctypes.Structure):
    _fields_=[("uMsg",w.DWORD),("wParamL",w.WORD),("wParamH",w.WORD)]
class INPUT_UNION(ctypes.Union):
    _fields_=[("mi",MOUSEINPUT),("ki",KEYBDINPUT),("hi",HARDWAREINPUT)]
class INPUT(ctypes.Structure):
    _fields_=[("type",w.DWORD),("u",INPUT_UNION)]
user.SendInput.argtypes=[w.UINT,ctypes.POINTER(INPUT),ctypes.c_int]
user.SendInput.restype=w.UINT
user.GetSystemMetrics.argtypes=[ctypes.c_int];user.GetSystemMetrics.restype=ctypes.c_int
user.SetCursorPos.argtypes=[ctypes.c_int,ctypes.c_int];user.SetCursorPos.restype=w.BOOL
user.GetAsyncKeyState.argtypes=[ctypes.c_int];user.GetAsyncKeyState.restype=ctypes.c_short
KEYS={"Enter":0x0D,"Backspace":8,"Tab":9,"Escape":27,"Delete":0x2E,"Insert":0x2D,"Home":0x24,"End":0x23,"PageUp":0x21,"PageDown":0x22,"ArrowLeft":0x25,"ArrowUp":0x26,"ArrowRight":0x27,"ArrowDown":0x28,**{f"F{i}":0x6F+i for i in range(1,13)}}
EXT=set(range(0x21,0x29))|{0x2D,0x2E}
def pressed(k): return bool(user.GetAsyncKeyState(k)&0x8000)
def emergency():return pressed(0x11) and pressed(0x12) and pressed(0x7B)
def key(vk,up=False,scan=0,unicode=False):
    flags=(2 if up else 0)|(4 if unicode else 1 if vk in EXT else 0)
    out=INPUT();out.type=1;out.u.ki=KEYBDINPUT(vk,scan,flags,0,0);return out
def mouse(flags,data=0):
    out=INPUT();out.type=0;out.u.mi=MOUSEINPUT(0,0,data&0xffffffff,flags,0,0);return out
def send(items,allowed):
    if not items or not allowed():return
    # Every command is a bounded, complete click or keystroke sequence.
    arr=(INPUT*len(items))(*items)
    n=user.SendInput(len(arr),arr,ctypes.sizeof(INPUT))
    if n<len(arr):
        # Attempt to release keys/buttons from an interrupted sequence.
        release=[]
        for i in items[:n]:
            if i.type==1 and not i.u.ki.dwFlags&2:
                k=i.u.ki;release.append(key(k.wVk,True,k.wScan,bool(k.dwFlags&4)))
            elif i.type==0:
                if i.u.mi.dwFlags&2:release.append(mouse(4))
                if i.u.mi.dwFlags&8:release.append(mouse(16))
        if release:
            a=(INPUT*len(release))(*release);user.SendInput(len(a),a,ctypes.sizeof(INPUT))
        raise RuntimeError("Windows не разрешила эту команду. Управление остановлено.")
def picture():
    image=ImageGrab.grab(all_screens=False)
    image.thumbnail((1600,1000))
    buf=io.BytesIO();image.convert("RGB").save(buf,"JPEG",quality=67,optimize=False);return buf.getvalue()
def apply(e,allowed):
    if not allowed() or emergency():return
    t=e["t"]
    if t=="click":
        x=round(e["x"]*max(0,user.GetSystemMetrics(0)-1));y=round(e["y"]*max(0,user.GetSystemMetrics(1)-1))
        if not user.SetCursorPos(x,y): raise RuntimeError("Не удалось переместить указатель")
        if allowed():send([mouse(2),mouse(4)] if e["button"]=="left" else [mouse(8),mouse(16)],allowed)
    elif t=="scroll":
        send([mouse(0x0800,e["d"]*120)],allowed)
    elif t=="text":
        u=e["value"].encode("utf-16-le")
        for i in range(0,len(u),2):
            if not allowed() or emergency():break
            unit=int.from_bytes(u[i:i+2],"little");send([key(0,scan=unit,unicode=True),key(0,True,scan=unit,unicode=True)],allowed)
    elif t=="key":
        vk=KEYS.get(e["k"])
        if vk is None:vk=ord(e["k"].upper())
        mods=[code for name,code in (("ctrl",0x11),("alt",0x12),("shift",0x10)) if e.get(name) and not pressed(code)]
        send([key(m) for m in mods]+[key(vk),key(vk,True)]+[key(m,True) for m in reversed(mods)],allowed)

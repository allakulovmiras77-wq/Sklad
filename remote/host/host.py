"""LT Remote Host: one interactive, consent-only Windows session, no unattended access."""
import base64, json, queue, threading, time, tkinter as tk, urllib.request, urllib.error, urllib.parse
from tkinter import ttk, messagebox
from protocol import pair,b64,encrypt,decrypt,validate
import windows_desktop as desktop

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs): return None
opener=urllib.request.build_opener(NoRedirect)

def server_url(value):
    u=urllib.parse.urlsplit(value.strip().rstrip("/"))
    if (u.scheme!="https" and not (u.scheme=="http" and u.hostname in ("localhost","127.0.0.1"))) or not u.hostname or u.username or u.password or u.path or u.query or u.fragment:
        raise ValueError("Укажите HTTPS-адрес сервера LT Remote без пути")
    return u.geturl()

def request(url,path,token,payload=None,method=None,raw=False):
    headers={"Authorization":"Bearer "+token}
    data=None
    if payload is not None:
        data=payload if raw else json.dumps(payload).encode()
        headers["Content-Type"]="application/octet-stream" if raw else "application/json"
    if method is None:method="POST" if payload is not None else "GET"
    req=urllib.request.Request(url+path,data=data,method=method,headers=headers)
    with opener.open(req,timeout=3.0) as res:
        body=res.read(400_001)
        if len(body)>400_000:raise ValueError("Ответ сервера слишком большой")
        return json.loads(body) if body else {}

class Run:
    def __init__(self,ui,url,enrollment):
        self.ui=ui;self.url=url;self.enrollment=enrollment;self.stop=threading.Event();self.allowed=threading.Event()
        self.decision=queue.Queue(maxsize=1);self.token=None;self.mode=None
    def post(self,kind,value=""):self.ui.events.put((self,kind,value))
    def finish(self,reason):
        self.allowed.clear();self.stop.set()
        token=self.token;self.token=None
        if token:
            try:request(self.url,"/api/close",token,method="POST")
            except Exception:pass
        self.post("finished",reason)
    def worker(self):
        try:
            room,key=pair()
            self.token=request(self.url,"/api/host/create",self.enrollment,{"room":room})["token"]
            self.enrollment=""
            self.post("code",room+"."+b64(key));self.post("state","Ожидание запроса оператора")
            pending_shown=False;frame_seq=0;last_seq=0;last_frame=0;began=0
            while not self.stop.is_set():
                if desktop.emergency():self.stop.set();break
                r=request(self.url,"/api/host/poll",self.token)
                if self.stop.is_set():break
                status=r.get("status")
                if status=="pending" and not pending_shown:
                    pending_shown=True;self.post("pending","Оператор LT Remote: "+str(r.get("operatorLabel") or "не указан")[:100]+". Разрешить доступ?")
                if status=="pending":
                    try:decision=self.decision.get_nowait()
                    except queue.Empty:decision=None
                    if decision=="deny":self.finish("Запрос отклонён");return
                    if decision in ("view","control"):
                        if self.stop.is_set():break
                        reply=request(self.url,"/api/host/approve",self.token,{"mode":decision})
                        if reply.get("status")!=decision:raise RuntimeError("Согласие не подтверждено сервером")
                        self.mode=decision;began=time.monotonic()
                        self.post("active",decision)
                        # Wait for the GUI to display the active-session indicator before capture.
                    time.sleep(.15);continue
                if status in ("control","view"):
                    if status!=self.mode or not began or time.monotonic()-began>1800:break
                    if not self.allowed.is_set():time.sleep(.12);continue
                    def permitted():return self.allowed.is_set() and not self.stop.is_set() and not desktop.emergency()
                    if status=="control" and last_frame and time.monotonic()-last_frame<3:
                        for blob in r.get("inputs",[]):
                            if not permitted():break
                            seq,events=validate(decrypt(key,room,"input",base64.b64decode(blob,validate=True)),last_seq)
                            last_seq=seq
                            for e in events:
                                if not permitted():break
                                desktop.apply(e,permitted)
                    if permitted():
                        image=desktop.picture()
                        if not permitted():break
                        frame_seq+=1
                        request(self.url,"/api/host/frame",self.token,
                                encrypt(key,room,"frame",frame_seq.to_bytes(8,"big")+image),raw=True)
                        last_frame=time.monotonic()
                    time.sleep(.24)
                elif status=="waiting":time.sleep(.65)
                else:break
            self.finish("Сеанс завершён")
        except urllib.error.HTTPError as e:
            self.finish("Сеанс завершён: "+("неверный ключ подключения" if e.code==401 else "нет активного соединения" if e.code==410 else "сервер отклонил запрос"))
        except Exception:
            self.finish("Сеанс остановлен: ошибка связи, шифрования или доступа к экрану")

class Host:
    def __init__(self,root):
        self.root=root;self.run=None;self.events=queue.Queue()
        root.title("LT Remote — помощь на этом компьютере")
        root.geometry("590x545");root.minsize(560,520)
        root.configure(bg="#102132");root.attributes("-topmost",True)
        style=ttk.Style();style.theme_use("clam")
        style.configure("TFrame",background="#102132");style.configure("TLabel",background="#102132",foreground="#edf5fb",font=("Segoe UI",11))
        style.configure("Title.TLabel",font=("Segoe UI",19,"bold"),foreground="#9ce4d4")
        style.configure("TButton",font=("Segoe UI",10),padding=8)
        frame=self.frame=ttk.Frame(root,padding=20);frame.pack(fill="both",expand=True)
        ttk.Label(frame,text="LT Remote",style="Title.TLabel").pack(anchor="w")
        ttk.Label(frame,text="Подключение только с вашим разрешением").pack(anchor="w",pady=(0,10))
        ttk.Label(frame,text="Адрес сервера HTTPS").pack(anchor="w")
        self.url=ttk.Entry(frame);self.url.pack(fill="x",pady=(0,8))
        ttk.Label(frame,text="Ключ компьютера (выдаёт владелец)").pack(anchor="w")
        self.secret=ttk.Entry(frame,show="*");self.secret.pack(fill="x",pady=(0,10))
        self.start=ttk.Button(frame,text="Создать одноразовый код",command=self.begin);self.start.pack(fill="x")
        self.code=tk.StringVar(value="Код ещё не создан")
        self.code_entry=ttk.Entry(frame,textvariable=self.code,state="readonly",font=("Consolas",11));self.code_entry.pack(fill="x",pady=(12,5))
        self.copy=ttk.Button(frame,text="Скопировать код",command=self.copy_code,state="disabled");self.copy.pack(anchor="w")
        self.status=tk.StringVar(value="Экран не передаётся")
        ttk.Label(frame,textvariable=self.status,wraplength=470).pack(anchor="w",pady=9)
        self.actions=ttk.Frame(frame);self.actions.pack(fill="x")
        self.allow=ttk.Button(self.actions,text="Разрешить управление",command=lambda:self.decide("control"),state="disabled");self.allow.pack(side="left",expand=True,fill="x")
        self.view=ttk.Button(self.actions,text="Только просмотр",command=lambda:self.decide("view"),state="disabled");self.view.pack(side="left",expand=True,fill="x",padx=4)
        self.deny=ttk.Button(self.actions,text="Отказать",command=lambda:self.decide("deny"),state="disabled");self.deny.pack(side="left",expand=True,fill="x")
        self.stop_button=tk.Button(frame,text="ОСТАНОВИТЬ СЕАНС  ·  Ctrl+Alt+F12",command=self.stop,bg="#9d3448",fg="white",activebackground="#b34a59",activeforeground="white",font=("Segoe UI",11,"bold"),height=2,state="disabled");self.stop_button.pack(fill="x",pady=(10,0))
        self.active_frame=ttk.Frame(root,padding=10)
        self.active_status=tk.StringVar()
        ttk.Label(self.active_frame,text="LT Remote · АКТИВНЫЙ СЕАНС",font=("Segoe UI",11,"bold"),foreground="#9ce4d4").pack(anchor="w")
        ttk.Label(self.active_frame,textvariable=self.active_status,wraplength=300).pack(anchor="w",pady=(3,4))
        tk.Button(self.active_frame,text="СТОП · Ctrl+Alt+F12",command=self.stop,bg="#9d3448",fg="white",activebackground="#b34a59",activeforeground="white",font=("Segoe UI",11,"bold")).pack(fill="x")
        root.protocol("WM_DELETE_WINDOW",self.close);root.bind("<Unmap>",self.on_unmap)
        root.after(80,self.tick)
    def begin(self):
        if self.run:return
        try:
            url=server_url(self.url.get());secret=self.secret.get()
            if len(secret)<32:raise ValueError("Ключ должен состоять минимум из 32 символов")
        except ValueError as e:messagebox.showerror("LT Remote",str(e),parent=self.root);return
        self.secret.delete(0,"end")
        self.run=Run(self,url,secret)
        self.start.configure(state="disabled");self.stop_button.configure(state="normal")
        self.status.set("Создаём защищённый сеанс…");threading.Thread(target=self.run.worker,daemon=True).start()
    def copy_code(self):
        if self.run and "." in self.code.get():
            self.root.clipboard_clear();self.root.clipboard_append(self.code.get())
    def decide(self,mode):
        r=self.run
        if not r or r.stop.is_set():return
        for b in (self.allow,self.deny,self.view):b.configure(state="disabled")
        try:r.decision.put_nowait(mode)
        except queue.Full:return
        self.status.set("Подтверждаем решение…")
    def stop(self):
        r=self.run
        if r:
            r.allowed.clear();r.stop.set();self.status.set("Передача остановлена. Закрываем сеанс…");self.active_status.set("Передача остановлена")
    def close(self):
        self.stop();self.root.destroy()
    def on_unmap(self,e):
        if e.widget==self.root and self.run and self.run.allowed.is_set():self.stop()
    def tick(self):
        if self.run and desktop.emergency():self.stop()
        while True:
            try:r,kind,value=self.events.get_nowait()
            except queue.Empty:break
            if r is not self.run:continue
            if kind=="finished":
                self.run=None;self.code.set("Код завершён");self.status.set(value);self.start.configure(state="normal");self.copy.configure(state="disabled");self.stop_button.configure(state="disabled")
                for b in (self.allow,self.deny,self.view):b.configure(state="disabled")
                self.active_frame.pack_forget();self.frame.pack(fill="both",expand=True)
                self.root.resizable(True,True);self.root.minsize(560,520);self.root.geometry("590x545")
                self.root.title("LT Remote — помощь на этом компьютере")
            elif r.stop.is_set():continue
            elif kind=="code":self.code.set(value);self.copy.configure(state="normal")
            elif kind=="pending":
                self.status.set(value);self.root.deiconify();self.root.lift()
                for b in (self.allow,self.view,self.deny):b.configure(state="normal")
            elif kind=="active":
                self.code.set("Одноразовый код использован");self.copy.configure(state="disabled")
                self.status.set("АКТИВНЫЙ СЕАНС: "+("разрешено управление мышью и клавиатурой" if value=="control" else "только просмотр"))
                self.active_status.set("Мышь и клавиатура разрешены" if value=="control" else "Только просмотр экрана")
                self.frame.pack_forget();self.active_frame.pack(fill="both",expand=True)
                self.root.minsize(330,120);self.root.geometry(f"340x135+{max(0,self.root.winfo_screenwidth()-360)}+12");self.root.resizable(False,False)
                self.root.title("LT Remote — АКТИВНЫЙ СЕАНС")
                self.root.deiconify();self.root.lift();self.root.update_idletasks()
                if self.root.state()=="normal" and not r.stop.is_set():r.allowed.set()
                else:self.stop()
            else:self.status.set(value)
        self.root.after(80,self.tick)

if __name__=="__main__":
    root=tk.Tk();Host(root);root.mainloop()

"""Shared session encoding, bounded input schema. No screen or device access."""
import base64, json, math, re, secrets
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
ROOM=re.compile(r"^[A-Za-z0-9_-]{16}$")
SPECIAL={"Enter","Backspace","Tab","Escape","Delete","Insert","Home","End","PageUp","PageDown","ArrowLeft","ArrowRight","ArrowUp","ArrowDown",*(f"F{i}" for i in range(1,13))}
def b64(data): return base64.urlsafe_b64encode(data).decode().rstrip("=")
def pair(): return b64(secrets.token_bytes(12)),secrets.token_bytes(32)
def aad(room,purpose): return f"lt-remote-{purpose}-v1|{room}".encode()
def encrypt(key,room,purpose,data):
    nonce=secrets.token_bytes(12)
    return nonce+AESGCM(key).encrypt(nonce,data,aad(room,purpose))
def decrypt(key,room,purpose,data):
    if len(data)<29: raise ValueError("short message")
    return AESGCM(key).decrypt(data[:12],data[12:],aad(room,purpose))
def coord(x):
    return type(x) in (int,float) and math.isfinite(x) and 0<=x<=1
def validate(payload,last_seq):
    p=json.loads(payload)
    if not isinstance(p,dict) or set(p)!={"seq","events"} or type(p["seq"]) is not int or not last_seq<p["seq"]<=2**53-1: raise ValueError("bad sequence")
    items=p["events"]
    if not isinstance(items,list) or not 1<=len(items)<=8: raise ValueError("bad batch")
    result=[]
    for e in items:
        if not isinstance(e,dict): raise ValueError("bad event")
        t=e.get("t")
        if t=="click":
            if set(e)!={"t","x","y","button"} or not coord(e["x"]) or not coord(e["y"]) or e["button"] not in ("left","right"): raise ValueError("bad click")
        elif t=="scroll":
            if set(e)!={"t","d"} or type(e["d"]) is not int or not -4<=e["d"]<=4 or not e["d"]: raise ValueError("bad scroll")
        elif t=="text":
            value=e.get("value")
            if set(e)!={"t","value"} or not isinstance(value,str) or not 1<=len(value)<=300 or any(ord(c)<32 or 0xD800<=ord(c)<=0xDFFF for c in value): raise ValueError("bad text")
        elif t=="key":
            k=e.get("k")
            if not set(e)<= {"t","k","ctrl","alt","shift"} or not isinstance(k,str) or not (k in SPECIAL or re.fullmatch("[A-Za-z0-9]",k)): raise ValueError("bad key")
            if any(type(e.get(m,False)) is not bool for m in ("ctrl","alt","shift")):raise ValueError("bad modifier")
            # The local emergency hotkey cannot be invoked by a remote command.
            if e.get("ctrl") and e.get("alt"): raise ValueError("reserved combination")
        else: raise ValueError("unknown event")
        result.append(e)
    return p["seq"],result

# Stable, self-certifying device identity; new ECDH keys for each request.
import hashlib, time
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec, utils
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

def unb64(value):
    if not isinstance(value,str) or not re.fullmatch(r"[A-Za-z0-9_-]+",value):
        raise ValueError("invalid encoded key")
    return base64.b64decode(value+"="*((-len(value))%4),altchars=b"-_",validate=True)

def new_identity(): return ec.generate_private_key(ec.SECP256R1())
def identity_bytes(identity):
    return identity.private_bytes(serialization.Encoding.PEM,serialization.PrivateFormat.PKCS8,serialization.NoEncryption())
def read_identity(data):
    key=serialization.load_pem_private_key(data,password=None)
    if not isinstance(key,ec.EllipticCurvePrivateKey) or not isinstance(key.curve,ec.SECP256R1):raise ValueError("invalid identity")
    return key
def public_der(identity):
    return identity.public_key().public_bytes(serialization.Encoding.DER,serialization.PublicFormat.SubjectPublicKeyInfo)
def device_id(identity): return hashlib.sha256(public_der(identity)).hexdigest()[:20].upper()
def public_point(key):
    return key.public_key().public_bytes(serialization.Encoding.X962,serialization.PublicFormat.UncompressedPoint)
def proof_message(room,point,stamp): return f"lt-remote-device-v3|{room}|{point}|{stamp}".encode("ascii")
def registration(identity,room,ephemeral):
    point=b64(public_point(ephemeral));stamp=int(time.time())
    sig=identity.sign(proof_message(room,point,stamp),ec.ECDSA(hashes.SHA256()))
    r,s=utils.decode_dss_signature(sig)
    return {"room":room,"devicePublic":b64(public_der(identity)),"hostPublic":point,"proofTime":stamp,"proof":b64(r.to_bytes(32,"big")+s.to_bytes(32,"big"))}
def agreement(key,other,room):
    peer=ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(),unb64(other))
    return HKDF(algorithm=hashes.SHA256(),length=32,salt=room.encode("ascii"),info=b"lt-remote-v3-aes").derive(key.exchange(ec.ECDH(),peer))

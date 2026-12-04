#!/usr/bin/env python3
"""
Copia as imagens dos projetos do portfolio que ainda estao no Squarespace para o repo
(intro/portfolio-img/<slug>/) e gera o SQL que troca as URLs no Supabase.

Uso (no Mac, na pasta do repo):
    python3 tools/migrate_squarespace_images.py

Pede o e-mail e a senha do admin (a mesma de intro.ojo-studio.com/admin) so para LER
todos os projetos, inclusive rascunhos. Nao grava nada no Supabase.

Saida:
    intro/portfolio-img/<slug>/cover.<ext>, 01.<ext>, 02.<ext>...
    tools/out/update_project_images.sql   (rodar no Supabase DEPOIS do deploy)
"""
import getpass, json, os, re, subprocess, sys, tempfile

SB_URL = 'https://znlglyeaceenywgkfhid.supabase.co'
SB_ANON = 'sb_publishable_QO1RQqlZpVjriLlLzl55iA_jbFO5XSN'
PUBLIC_BASE = 'https://intro.ojo-studio.com/portfolio-img'
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
IMG_DIR = os.path.join(ROOT, 'intro', 'portfolio-img')
OUT_SQL = os.path.join(ROOT, 'tools', 'out', 'update_project_images.sql')
EXT = {'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/avif': 'avif'}


def curl(args, data=None):
    """Chama o curl do sistema (evita problemas de certificado do Python no Mac)."""
    cmd = ['curl', '-sS', '--fail-with-body', '-L'] + args
    if data is not None:
        cmd += ['--data-binary', '@-']
    r = subprocess.run(cmd, input=(data.encode() if data is not None else None), capture_output=True)
    if r.returncode != 0:
        raise RuntimeError((r.stderr or r.stdout).decode(errors='replace').strip()[:300])
    return r.stdout


def login():
    email = input('Admin e-mail: ').strip()
    pw = getpass.getpass('Password: ')
    out = curl(['-X', 'POST', f'{SB_URL}/auth/v1/token?grant_type=password',
                '-H', f'apikey: {SB_ANON}', '-H', 'Content-Type: application/json'],
               json.dumps({'email': email, 'password': pw}))
    tok = json.loads(out).get('access_token')
    if not tok:
        sys.exit('Login falhou.')
    return tok


def load_projects(tok):
    out = curl([f'{SB_URL}/rest/v1/projects?select=id,slug,cover_image,images&order=order_index.asc',
                '-H', f'apikey: {SB_ANON}', '-H', f'Authorization: Bearer {tok}'])
    return json.loads(out)


def is_sq(u):
    return isinstance(u, str) and 'squarespace' in u


def download(url, dest_noext):
    """Baixa no maximo 2500 px de largura; pede WebP e usa a extensao do tipo que vier."""
    u = re.sub(r'([?&])format=[^&]*', r'\1', url).rstrip('?&')
    u += ('&' if '?' in u else '?') + 'format=2500w'
    with tempfile.NamedTemporaryFile(delete=False) as t:
        tmp = t.name
    hdr = curl(['-o', tmp, '-D', '-', '-H', 'Accept: image/webp,image/avif;q=0.9,image/*;q=0.8', u]).decode(errors='replace')
    ctypes = re.findall(r'(?im)^content-type:\s*([^;\r\n]+)', hdr)
    ctype = (ctypes[-1] if ctypes else '').strip().lower()
    ext = EXT.get(ctype) or (os.path.splitext(url.split('?')[0])[1].lstrip('.').lower() or 'jpg')
    if ext == 'jpeg':
        ext = 'jpg'
    if os.path.getsize(tmp) < 1024:
        os.unlink(tmp)
        raise RuntimeError(f'arquivo vazio ou invalido ({ctype or "sem tipo"})')
    dest = f'{dest_noext}.{ext}'
    os.replace(tmp, dest)
    return os.path.basename(dest), os.path.getsize(dest)


def sql_str(s):
    return "'" + s.replace("'", "''") + "'"


def main():
    tok = login()
    projects = load_projects(tok)
    print(f'{len(projects)} projetos encontrados.\n')
    os.makedirs(IMG_DIR, exist_ok=True)
    os.makedirs(os.path.dirname(OUT_SQL), exist_ok=True)
    stmts, fails, total = [], [], 0
    for p in projects:
        slug = p['slug']
        cover = p.get('cover_image')
        imgs = p.get('images') or []
        if not (is_sq(cover) or any(is_sq(x) for x in imgs)):
            continue
        folder = os.path.join(IMG_DIR, slug)
        os.makedirs(folder, exist_ok=True)
        done = {}

        def move(url, name):
            if not is_sq(url):
                return url
            if url in done:
                return done[url]
            try:
                fn, size = download(url, os.path.join(folder, name))
                new = f'{PUBLIC_BASE}/{slug}/{fn}'
                done[url] = new
                print(f'  ok   {slug}/{fn}  ({size // 1024} KB)')
                return new
            except Exception as e:
                fails.append((slug, url, str(e)))
                print(f'  ERRO {slug}: {e}')
                return url  # mantem a URL antiga

        print(slug)
        new_cover = move(cover, 'cover')
        new_imgs = [move(u, f'{i + 1:02d}') for i, u in enumerate(imgs)]
        total += len(done)
        sets = []
        if new_cover != cover:
            sets.append(f'cover_image = {sql_str(new_cover)}')
        if new_imgs != imgs:
            arr = 'ARRAY[' + ', '.join(sql_str(x) for x in new_imgs) + ']::text[]'
            sets.append(f'images = {arr}')
        if sets:
            stmts.append(f"UPDATE projects SET {', '.join(sets)}, updated_at = now() WHERE id = {sql_str(p['id'])};")

    with open(OUT_SQL, 'w') as f:
        f.write('-- Gerado por tools/migrate_squarespace_images.py\n')
        f.write('-- Rode no Supabase SOMENTE depois que intro/portfolio-img estiver no ar (main + deploy da Vercel).\n')
        f.write('BEGIN;\n' + '\n'.join(stmts) + '\nCOMMIT;\n')
    print(f'\n{total} imagens copiadas para intro/portfolio-img/')
    print(f'SQL com {len(stmts)} projetos: tools/out/update_project_images.sql')
    if fails:
        print(f'\nATENCAO: {len(fails)} imagens falharam e continuam apontando para o Squarespace:')
        for s, u, e in fails:
            print(f'  {s}: {u}\n    {e}')


if __name__ == '__main__':
    main()

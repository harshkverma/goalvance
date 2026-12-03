#!/usr/bin/env python3
"""Run from the Goalvance repository root; extracted update directory can live anywhere."""
from pathlib import Path
import argparse, subprocess, shutil, re
parser=argparse.ArgumentParser()
parser.add_argument('--check',action='store_true')
args=parser.parse_args()
source=Path(__file__).resolve().parent
root=Path.cwd()
branch=subprocess.check_output(['git','branch','--show-current'],text=True).strip()
if branch != 'release/v1.0-free': raise SystemExit('Switch to release/v1.0-free first.')
if not (root/'package.json').is_file() or not (root/'supabase/migrations').is_dir(): raise SystemExit('Run from the Goalvance repository root.')
settings=root/'app/settings.tsx'
s=settings.read_text()
if 'import { env } from "@/lib/env";' not in s:
    s='import { env } from "@/lib/env";\n'+s
start='          <Row icon="sparkles-outline" label="Automatic AI briefings"'
end='          <Row icon="chatbubbles-outline" label="Clear chat history"'
if '{env.enablePurchases && <Row icon="sparkles-outline" label="Automatic AI briefings"' not in s:
    if s.count(start)!=1 or s.count(end)!=1: raise SystemExit('Settings changed unexpectedly; no files copied. Send app/settings.tsx for review.')
    a=s.index(start); b=s.index(end,a)
    block=s[a:b].rstrip()
    if not block.endswith('/>'): raise SystemExit('Unexpected briefing row ending; no files copied.')
    s=s[:a]+block.replace(start,'          {env.enablePurchases && <Row icon="sparkles-outline" label="Automatic AI briefings"',1)+'}\n'+s[b:]
files=[p for p in source.rglob('*') if p.is_file() and p.relative_to(source).parts[0] in ('app','src','supabase')]
for p in files:
    dest=root/p.relative_to(source)
    if not dest.parent.is_dir(): raise SystemExit(f'Missing directory: {dest.parent}; no files copied.')
    print(('WOULD COPY ' if args.check else 'COPY ')+str(p.relative_to(source)))
print(('WOULD PATCH ' if args.check else 'PATCH ')+'app/settings.tsx')
if not args.check:
    for p in files: shutil.copyfile(p,root/p.relative_to(source))
    settings.write_text(s)
print('Preview complete.' if args.check else 'Update applied. Run tests and inspect git diff before committing.')

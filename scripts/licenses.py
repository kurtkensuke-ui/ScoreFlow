"""Run after npm ci and installing Python requirements in the active environment."""
from pathlib import Path
from importlib.metadata import distributions
import json
base=Path(__file__).resolve().parents[1]
packages=json.loads((base/'frontend/package-lock.json').read_text())['packages']
table=['# インストール時のライブラリ一覧','', 'テスト環境の Python パッケージと npm のロックファイルを基に作成しました。開発専用、任意の OS 用パッケージを含みます。','', '| npm | バージョン | ライセンス |','|---|---|---|']
notices=[]
for key,info in sorted(packages.items()):
    if not key: continue
    name=key.split('node_modules/')[-1]
    table.append('| '+name+' | '+info.get('version','')+' | '+str(info.get('license','同梱文書を参照'))+' |')
    if info.get('dev'):continue
    path=base/'frontend'/key
    if not path.is_dir():continue
    for f in path.iterdir():
        if f.name.lower().startswith(('license','licence','notice')) and f.is_file():
            notices.append('\n\n'+name+' '+info['version']+' — '+f.name+'\n\n'+f.read_text(errors='replace'))
table.extend(['','| Python | バージョン | ライセンス |','|---|---|---|'])
for item in sorted(distributions(),key=lambda x:x.name.lower()):
    meta=item.metadata
    lic=meta.get('License-Expression') or meta.get('License') or ', '.join(x.split(' :: ')[-1] for x in meta.get_all('Classifier',[]) if x.startswith('License ::'))
    if len(lic)>100:lic=lic.split('\n')[0][:80]
    table.append(f"| {item.name} | {item.version} | {lic or '配布物のライセンスを参照'} |")
(base/'docs/dependencies.md').write_text('\n'.join(table)+'\n',encoding='utf-8')
(base/'frontend/public/licenses.txt').write_text('ScoreFlow / npm third-party notices\n'+''.join(notices),encoding='utf-8')

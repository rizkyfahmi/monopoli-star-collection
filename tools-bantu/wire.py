import sys,re
# usage: wire.py file  call_pattern_prefix  [refname]
f=sys.argv[1]; anchor=sys.argv[2]; call=sys.argv[3]; decl=sys.argv[4]
s=open(f,encoding='utf-8',newline='').read()
nl='\n'
assert 'useBotDriver' not in s
# import after the last top-level import line
lines=s.split(nl)
last=max(i for i,l in enumerate(lines) if re.match(r"^(import .* from .*;?|\} from .*;?)\s*$",l))
lines.insert(last+1,"import { useBotDriver } from '../../src/bot/useBot';")
s=nl.join(lines)
# declaration after anchor line
i=s.index(anchor); e=s.index(nl,i)
s=s[:e]+nl+"  // Mode bot (hanya untuk merekam klip contoh, aktif lewat ?bot=<seed>)."+nl+"  const botRef = useBotDriver(() => import('./bot'));"+s[e:]
# call before the update line
m=re.search(r"^([ \t]*).*"+re.escape(call),s,flags=re.M)
ind=m.group(1)
s=s[:m.start()]+ind+decl+nl+s[m.start():]
open(f,'w',encoding='utf-8',newline='').write(s)
print('ok',f)


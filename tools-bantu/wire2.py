import sys,re
# usage: wire2.py file  anchor_prefix   (untuk game yang memakai buildCombinedMoves)
f=sys.argv[1]; anchor=sys.argv[2]
s=open(f,encoding='utf-8',newline='').read()
nl='\n'
assert 'useBotDriver' not in s
lines=s.split(nl)
last=max(i for i,l in enumerate(lines) if re.match(r"^(import .* from .*;?|\} from .*;?)\s*$",l))
lines.insert(last+1,"import { useBotDriver } from '../../src/bot/useBot';")
s=nl.join(lines)
i=s.index(anchor); e=s.index(nl,i)
s=s[:e]+nl+"  // Mode bot (hanya untuk merekam klip contoh, aktif lewat ?bot=<seed>)."+nl+"  const botRef = useBotDriver(() => import('./bot'));"+s[e:]
m=re.search(r"^([ \t]*)(const events = )?engine\.update\((\w+), \{ moves: buildCombinedMoves\(\) \}\)",s,flags=re.M)
assert m, 'update call not found'
ind=m.group(1); dt=m.group(3)
pre=f"{ind}const driven = buildCombinedMoves();{nl}{ind}botRef.current?.(engine.state, driven, {dt});{nl}"
line=m.group(0).replace("buildCombinedMoves()","driven")
s=s[:m.start()]+pre+line+s[m.end():]
open(f,'w',encoding='utf-8',newline='').write(s)
print('ok',f)

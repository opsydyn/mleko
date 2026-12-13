from pathlib import Path
import sys
here=Path(__file__).resolve().parent
scale=here.parent/'mleko-scale'
sys.path.insert(0,str(scale))
from probe import candidate as reference, music
before=reference.replace('48768','48769')
after=reference.replace('8aa1a2ee23f84faf53db7fbf2a16dc69436a91d74f2c68503efdce38eed18b30','0f9e0d86ea38880f7a4759e66b6b5b33dd5f29e77c21d5bb2448f8d4485e5f8d').replace('O3(f,Te)','D3(f,Pe)').replace('(Te.set(','(Pe.set(').replace('be.step','Ce.step').replace('be.reset','Ce.reset').replace('scale=reference','scale=reference&feedback=balanced')

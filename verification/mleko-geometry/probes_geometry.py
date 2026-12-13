from pathlib import Path
import sys
here=Path(__file__).resolve().parent
scale=here.parent/'mleko-scale'
sys.path.insert(0,str(scale))
from probe import candidate as reference, music
before=reference.replace('48768','48769')
after=reference.replace('8aa1a2ee23f84faf53db7fbf2a16dc69436a91d74f2c68503efdce38eed18b30','276b1d7acbeb713eb3b4f971214859a8decf44d344eefa69c5206cc1bed69e35').replace('O3(f,Te)','O3(f,Ae)').replace('(Te.set(','(Ae.set(').replace('be.step','xe.step').replace('be.reset','xe.reset').replace('scale=reference','scale=reference&geometry=native')

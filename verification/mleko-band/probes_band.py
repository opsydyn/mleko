from pathlib import Path
import sys
here=Path(__file__).resolve().parent
scale=here.parent/'mleko-scale'
sys.path.insert(0,str(scale))
from probe import candidate as reference, music
before=reference.replace('48768','48769')
after=reference.replace('8aa1a2ee23f84faf53db7fbf2a16dc69436a91d74f2c68503efdce38eed18b30','32c7aa04771022b0f383f0b6fc8616119942e001a6c5036911b851508d12c117').replace('O3(f,Te)','E3(f,Ne)').replace('(Te.set(','(Ne.set(').replace('be.step','Se.step').replace('be.reset','Se.reset').replace('scale=reference','scale=reference&feedback=fine')

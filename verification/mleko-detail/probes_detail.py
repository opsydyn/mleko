from pathlib import Path
import sys
here=Path(__file__).resolve().parent
scale=here.parent/'mleko-scale'
sys.path.insert(0,str(scale))
from probe import candidate as reference, music
before=reference.replace('48768','48769')
after=reference.replace('8aa1a2ee23f84faf53db7fbf2a16dc69436a91d74f2c68503efdce38eed18b30','29c730c0faa8caed3abde23f2bb40b5d2974d3749ce1e1b2c4ba5d2d1793647d').replace('O3(f,Te)','D3(f,Te)').replace('scale=reference','scale=reference&detail=on')

"""The players and rooms of sound/studio, used as they are, with everything this program writes kept in its own folder."""
import os, sys
from place import *
os.environ.setdefault('NUMBA_CACHE_DIR', HERE + '/work/numba'); sys.dont_write_bytecode = True
if STUDIO not in sys.path: sys.path.insert(1, STUDIO)
import cast
cast.CACHE = HERE + '/work/cache'; os.makedirs(cast.CACHE, exist_ok=True)
from cast import *
from cast import _sing, _KERNEL, _T, _P
import perform, fx, page
from page import quote
from rooms import room
from perform import just, audio, zones
from place import *

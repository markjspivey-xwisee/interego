"""Where the recordings lie (build/sound/dl, by fetch.sh) and what is made of them (build/sound/lib)."""
import os
HOME = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../build/sound'))
SR = 48000

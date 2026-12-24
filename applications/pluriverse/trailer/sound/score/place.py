"""Where the score finds its things: all of it under build/, but for the programs. The engine is not among them; feet.mjs takes it from painter/engine.mjs."""
import os
SRC = os.path.dirname(os.path.abspath(__file__)); BUILD = os.path.normpath(SRC + '/../../build')
STUDIO = os.path.normpath(SRC + '/../studio')   # the players and the rooms
SOUND = BUILD + '/sound'; SHOTS = BUILD + '/shots'   # the recordings and what is made of them; the shots
HERE = BUILD + '/score'; os.makedirs(HERE + '/work', exist_ok=True)   # what the score writes
FPS, SR = 24, 48000

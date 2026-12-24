"""pyworld, as `pw`. When it is loaded it asks pkg_resources for its own version number, and setuptools has had no pkg_resources since 82. That one question is answered here, so setuptools is not needed."""
import sys, types
from importlib.metadata import version
if 'pkg_resources' in sys.modules: import pyworld as pw
else:
    sys.modules['pkg_resources'] = types.SimpleNamespace(get_distribution=lambda name: types.SimpleNamespace(version=version(name)))
    try: import pyworld as pw
    finally: del sys.modules['pkg_resources']

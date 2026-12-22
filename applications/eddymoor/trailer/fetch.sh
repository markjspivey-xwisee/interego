#!/usr/bin/env bash
# Fetches the recordings and the voice into build/ (about 1.4 GB), each checked against the copy the trailer was made with.
set -euo pipefail
cd "$(dirname "$0")"; mkdir -p build/samples build/voice build/whisper
get() { # sha256 path address
  if [ -f "$2" ] && echo "$1  $2" | sha256sum -c --quiet 2>/dev/null; then return; fi
  echo "fetching $2"; curl -fsSL --retry 3 -o "$2" "$3"; echo "$1  $2" | sha256sum -c --quiet
}
# The orchestra: VSCO 2 Community Edition, CC0. Only the instruments the score uses.
if [ ! -f build/samples/vsco/LICENSE ]; then
  rm -rf build/samples/vsco; git clone -q --depth 1 --filter=blob:none --no-checkout https://github.com/sgossner/VSCO-2-CE build/samples/vsco
  ( cd build/samples/vsco; git fetch -q --depth 1 origin 440300901dfe9275fd84e0b7763af1f8443ae62e; git sparse-checkout init --no-cone; git sparse-checkout set --stdin <<'S'
/Strings/Cello Section/susvib/
/Strings/Cello Section/spic/
/Strings/Cello Section/trem/
/Strings/Cello Section/pizzT/
/Strings/Viola Section/susvib/
/Strings/Viola Section/spic/
/Strings/Viola Section/trem/
/Strings/Violin Section/susVib/
/Strings/Violin Section/Spic/
/Strings/Violin Section/Trem/
/Strings/Solo Contrabass/SusVib/
/Strings/Solo Contrabass/Spic/
/Strings/Solo Violin/Arco Vib/
/Strings/Harp/
/Brass/F Horn/sus/
/Brass/Tenor Trombone/sus/
/Brass/Tuba/sus/
/Woodwinds/Flute/susvib/
/Woodwinds/Flute/expvib/
/Percussion/
/LICENSE
/Readme.txt
S
    git checkout -q 440300901dfe9275fd84e0b7763af1f8443ae62e )
fi
# The choir: Florestan Ahh Choir, CC0.
get 72ea638ef26abb800c55f956e9e2110b17abb6d573002d5863b42a88ff2681a8 build/samples/ahh.sf2 https://huggingface.co/datasets/NicolaDiSalvatore/florestan-ahh-choir-soundfont/resolve/main/052_Florestan_Ahh_Choir.sf2
# The voice: Kokoro 82M, Apache-2.0. The whispers are made with it, and new narration if you want any.
K=https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0
get 7d5df8ecf7d4b1878015a32686053fd0eebe2bc377234608764cc0ef3636a6c5 build/voice/kokoro-v1.0.onnx $K/kokoro-v1.0.onnx
get bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d build/voice/voices-v1.0.bin $K/voices-v1.0.bin
# A speech recogniser, for check/listen.py only: ./fetch.sh checks
if [ "${1:-}" = checks ]; then
  W=https://huggingface.co/Systran/faster-whisper-base.en/resolve/main
  get f3bc3821e9fc76a27bae538e11ae5b677dcdd352b4600429ce7951d398569aeb build/whisper/config.json $W/config.json
  get 2a166925539a16005f14ff328359f9b9adb9dc4fb631bb3b227526862e93e2ef build/whisper/model.bin $W/model.bin
  get 929c5252409436dce1b38a75d1abbcb5e132d170d8e324e4e04ed915fa2d22df build/whisper/tokenizer.json $W/tokenizer.json
  get ff77588746d3a2595d32ab5b69ffd7b95ce2441ac57533cb66fc3eb575a115cf build/whisper/vocabulary.txt $W/vocabulary.txt
fi
echo ready

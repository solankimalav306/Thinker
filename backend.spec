# -*- mode: python ; coding: utf-8 -*-

from PyInstaller.utils.hooks import collect_submodules, collect_dynamic_libs

# liteparse (offline OCR) loads some of its own modules by name at run time, which PyInstaller cannot see
liteparse_modules = collect_submodules('liteparse')
liteparse_libs = collect_dynamic_libs('liteparse')       # pdfium.dll sits next to the compiled module and is loaded by path

a = Analysis(
    ['agent-handler\\main.py'],
    pathex=['agent-handler'],
    binaries=liteparse_libs,
    datas=[],
    hiddenimports=['uvicorn', 'uvicorn.loops', 'uvicorn.loops.auto', 'uvicorn.protocols', 'uvicorn.protocols.http', 'uvicorn.protocols.http.auto', 'uvicorn.protocols.websockets', 'uvicorn.protocols.websockets.auto', 'uvicorn.lifespan', 'uvicorn.lifespan.on'] + liteparse_modules,
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=[],
    noarchive=False,
    optimize=0,
)
pyz = PYZ(a.pure)

# One-dir, not one-file: a one-file exe unpacks the whole bundle (LangChain, numpy, ...) to a temp folder on every
# launch, which costs seconds. One-dir keeps the files next to the exe, so the backend starts straight away.
exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name='backend',
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,
    console=True,
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
)

coll = COLLECT(
    exe,
    a.binaries,
    a.datas,
    strip=False,
    upx=False,
    name='backend',
)

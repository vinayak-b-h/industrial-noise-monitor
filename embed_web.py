# PlatformIO pre-build script: copies web/index.html into include/app_page.h
Import("env")
import os
root = env["PROJECT_DIR"]
src = os.path.join(root, "web", "index.html")
dst = os.path.join(root, "include", "app_page.h")
html = open(src, encoding="utf-8").read()
out = '#pragma once\n#include <pgmspace.h>\nconst char PAGE[] PROGMEM = R"HTML(' + html + ')HTML";\n'
if not os.path.exists(dst) or open(dst, encoding="utf-8").read() != out:
    open(dst, "w", encoding="utf-8").write(out)

.DEFAULT_GOAL := all
ZIRAN ?= ./scripts/ziran.sh
# Gradle invokes make again for portable bundles. Inherited environment
# variables otherwise export these shell-derived paths while resolving them.
unexport ZIRAN_ROOT KRYON_DIR MINGCUTE_DIR LIBOQS_DIR MONOCYPHER_DIR QRCODE_DIR WORKBOOK_DIR TASKMGR_DIR ENTITY_DIR APPS_DIR AUTH_DIR CRYPTO_DIR
# Local overrides refer to the real root repositories. Published builds
# require the exact versions recorded in the committed lock.
LOCK_FLAGS := $(if $(wildcard ziran.local.toml),,--locked)
# Package resolution may build its compiler. Do not pass this make's target
# overrides or jobserver descriptors to that independent package build.
PACKAGE_ZIRAN = env -u MAKEFLAGS -u MFLAGS -u MAKEOVERRIDES $(ZIRAN)
# Resolve the locked graph once instead of once per dependency on every make.
PACKAGE_PATHS := $(shell $(PACKAGE_ZIRAN) pkg paths ziran kryon mingcute liboqs monocypher qrcode workbook taskmgr entity apps auth crypto $(LOCK_FLAGS) | python3 -c 'import json, sys; print(" ".join(item["path"] for item in json.load(sys.stdin)))')
ifneq ($(words $(PACKAGE_PATHS)),12)
$(error Cannot resolve Werkzeug package paths)
endif
ZIRAN_ROOT := $(word 1,$(PACKAGE_PATHS))
KRYON_DIR := $(word 2,$(PACKAGE_PATHS))
MINGCUTE_DIR := $(word 3,$(PACKAGE_PATHS))
# Account sync: ML-DSA-44 account keys from liboqs, and Ed25519, X25519,
# BLAKE2b and XChaCha20-Poly1305 from Monocypher.
LIBOQS_DIR := $(word 4,$(PACKAGE_PATHS))
MONOCYPHER_DIR := $(word 5,$(PACKAGE_PATHS))
QRCODE_DIR := $(word 6,$(PACKAGE_PATHS))
WORKBOOK_DIR := $(word 7,$(PACKAGE_PATHS))
TASKMGR_DIR := $(word 8,$(PACKAGE_PATHS))
ENTITY_DIR := $(word 9,$(PACKAGE_PATHS))
APPS_DIR := $(word 10,$(PACKAGE_PATHS))
# Auth is its own package; SHA-256 and PBKDF2 come from the crypto package.
AUTH_DIR := $(word 11,$(PACKAGE_PATHS))
CRYPTO_DIR := $(word 12,$(PACKAGE_PATHS))
# Qualified entries retain each package's import aliases while using the
# consumer's locked compiler, UI library and runtime.
LIBOQS_FLAGS := -DCMAKE_BUILD_TYPE=MinSizeRel -DBUILD_SHARED_LIBS=OFF -DOQS_BUILD_ONLY_LIB=ON \
	-DOQS_USE_OPENSSL=OFF -DOQS_DIST_BUILD=OFF -DOQS_OPT_TARGET=generic '-DOQS_MINIMAL_BUILD=SIG_ml_dsa_44;KEM_ml_kem_768'
CC ?= cc
BIN_DIR ?= $(HOME)/bin
DATA_DIR ?= $(if $(XDG_DATA_HOME),$(XDG_DATA_HOME),$(HOME)/.local/share)
DESKTOP_DIR ?= $(shell xdg-user-dir DESKTOP 2>/dev/null)
# The tool bundles and Werkzeug's other files.
LIB_DIR ?= $(HOME)/.local/lib/werk
WEB_CC ?= $(if $(wildcard $(HOME)/emsdk/upstream/emscripten/emcc),$(HOME)/emsdk/upstream/emscripten/emcc,emcc)
SOURCES := $(wildcard src/*.zi src/*.ts src/*.tsx apps/*/*.zi apps/*/*.ts apps/*/*.tsx)
LIBRARY_SOURCES = $(wildcard $(KRYON_DIR)/src/ui/*.zi $(KRYON_DIR)/src/ui/*/*.zi $(KRYON_DIR)/src/tsx/*.zi $(KRYON_DIR)/src/tsx/*.ts $(KRYON_DIR)/src/tsx/*.tsx $(KRYON_DIR)/src/backend/*.zi $(KRYON_DIR)/src/backend/*/*.zi $(ZIRAN_ROOT)/std/*.zi $(ZIRAN_ROOT)/std/*/*.zi)
ZIRAN_RUNTIME_SOURCES = $(wildcard $(ZIRAN_ROOT)/cmd/zir/*.[ch] $(ZIRAN_ROOT)/include/*.h)
ENTITY_SOURCES = $(wildcard $(ENTITY_DIR)/src/*.zi $(ENTITY_DIR)/src/*.ts $(ENTITY_DIR)/src/*.tsx $(ENTITY_DIR)/assets/entity/*)
CFLAGS := -std=c99 -O2 -Wno-unused-variable -I$(ZIRAN_ROOT)/include
PROJECT := --project $(LOCK_FLAGS)
ANDROID_ABIS ?= armeabi-v7a,arm64-v8a
# Bound native compiler work started by Ziran tooling.
ZIRAN_JOBS ?= 2
export ZIRAN_JOBS
export WERK_BUILD_COMPILER = $(ZIRAN)
export WERK_BUILD_TOOLCHAIN = $(ZIRAN_ROOT)
export WERK_BUILD_LIBRARIES = $(MONOCYPHER_DIR) $(LIBOQS_DIR)
CLI_SOURCES := apps/pass/cli.zi apps/pass/cli_profiles.zi apps/pass/cli_native.zi \
	apps/pass/pass_core.zi apps/pass/pass_text.zi src/version.zi
CLI_LIBRARY_SOURCES = $(CRYPTO_SOURCES) $(wildcard $(ZIRAN_ROOT)/std/*.zi $(ZIRAN_ROOT)/std/*/*.zi $(ZIRAN_ROOT)/include/*.h)
DESKTOP_SOURCES = $(wildcard src/*.zi src/*.tsx) $(wildcard $(WORKBOOK_DIR)/src/*.zi $(WORKBOOK_DIR)/src/*.tsx) $(wildcard $(TASKMGR_DIR)/src/*.zi $(TASKMGR_DIR)/src/*.ts $(TASKMGR_DIR)/src/*.tsx) $(CRYPTO_SOURCES) $(LIBRARY_SOURCES) $(ENTITY_SOURCES)
MONOCYPHER_OBJECTS := build/monocypher/monocypher.o build/monocypher/monocypher-ed25519.o
NATIVE_LIBS = $(abspath $(MONOCYPHER_OBJECTS) build/ziran/libziran.a build/liboqs/lib/liboqs.a) \
	$(shell pkg-config --libs sdl2 cairo freetype2 fontconfig pangocairo gtk+-3.0) -lX11 -l:libcurl.so.4 -lm -lpthread

.PHONY: all apps portable-apps cli gui native preview verify run test source-check core-test ziran-core-test cli-test pass-state-test app-logic-test lesspass-compat-test entity-account-test gui-smoke gui-test web web-canvas site web-smoke android-debug android-emulator android-release android-smoke android-input-test e2e check-package-urls install install-cli install-gui uninstall-cli uninstall-gui package-deb package-appimage
all: cli gui
native: all

# Ziran preserves identical C/headers and prunes stale generated units.
# Native make keeps per-file objects with the host's existing link contract.
build/generated/cli/.complete: $(CLI_SOURCES) $(CLI_LIBRARY_SOURCES) ziran.toml ziran.lock Makefile build/native-config.json
	mkdir -p $(@D)
	$(ZIRAN) build $(PROJECT) --target=c --emit-main --entry cli:main -o $(@D) apps/pass/cli.zi
	touch $@
build/pass: build/generated/cli/.complete native-build-force
	$(MAKE) -f scripts/native.mk SOURCE_DIR=build/generated/cli OUTPUT=$@ \
		CC="$(CC)" CFLAGS="$(CFLAGS)" LDFLAGS="$(LDFLAGS)" LDLIBS="$(LDLIBS)" \
		NATIVE_INPUTS=build/generated/cli/.complete
pass: build/pass
	cp $< $@.new
	mv -f $@.new $@
cli: pass

# Each app is its own bundle, shared by the desktop, web and Android hosts.
APPS := pass calculator clock calendar gallery
PORTABLE_BUNDLES := $(APPS:%=build/apps/%.zx) build/apps/auth.zx build/apps/entity.zx build/apps/apps.zx build/apps/workbook.zx build/apps/taskmgr.zx
APP_BUNDLES := $(PORTABLE_BUNDLES)
CRYPTO_SOURCES = $(wildcard $(CRYPTO_DIR)/src/*.zi)
APPS_UI_SOURCES = $(wildcard $(APPS_DIR)/src/*.zi $(APPS_DIR)/src/*.ts $(APPS_DIR)/src/*.tsx $(APPS_DIR)/ui/*.zi $(APPS_DIR)/ui/*.ts $(APPS_DIR)/ui/*.tsx $(APPS_DIR)/ui/locales/*.json)
apps: $(APP_BUNDLES)
portable-apps: $(PORTABLE_BUNDLES)
# Compile the shared screen with the host's compiler and UI library. The
# reviewed payload must match both the build pin and the native host pin.
build/apps/apps.zx: $(APPS_UI_SOURCES) $(LIBRARY_SOURCES) $(ZIRAN_RUNTIME_SOURCES) ziran.lock apps-controller.sha256 Makefile
	mkdir -p $(@D)
	@$(ZIRAN) bundle $(PROJECT) --root $(APPS_DIR)/ui --define KRYON_HOSTED_UI \
			--entry apps__apps:Main -o "$@.new" $(APPS_DIR)/ui/apps.zi && \
		test "$$(sha256sum "$@.new" | cut -d " " -f 1)" = "$$(cat apps-controller.sha256)" && \
		mv -f "$@.new" "$@"
.SECONDEXPANSION:
build/apps/%.zx: $$(wildcard apps/$$*/*.zi apps/$$*/*.tsx apps/$$*/assets/*) $(CRYPTO_SOURCES) $(LIBRARY_SOURCES) $(ZIRAN_RUNTIME_SOURCES) ziran.lock Makefile
	mkdir -p $(@D)
	$(ZIRAN) bundle $(PROJECT) --root . --define KRYON_HOSTED_UI --define WERK_APP \
		$(if $(wildcard apps/$*/assets),--asset-dir assets=apps/$*/assets) --entry $*:Main -o $@ apps/$*/$*.zi

build/apps/auth.zx: $(wildcard $(AUTH_DIR)/src/*.zi $(AUTH_DIR)/src/*.tsx) $(CRYPTO_SOURCES) $(LIBRARY_SOURCES) $(ZIRAN_RUNTIME_SOURCES) ziran.lock Makefile
	mkdir -p $(@D)
	$(ZIRAN) bundle $(PROJECT) --root $(AUTH_DIR) --define KRYON_HOSTED_UI --define WERK_APP \
		--entry auth__auth_app:Main -o $@ $(AUTH_DIR)/src/auth_app.zi

build/apps/workbook.zx: $(wildcard $(WORKBOOK_DIR)/src/*.zi $(WORKBOOK_DIR)/src/*.tsx) $(LIBRARY_SOURCES) $(ZIRAN_RUNTIME_SOURCES) ziran.lock Makefile
	mkdir -p $(@D)
	$(ZIRAN) bundle $(PROJECT) --root $(WORKBOOK_DIR) \
		--define KRYON_HOSTED_UI --entry workbook__app:Main -o $@ $(WORKBOOK_DIR)/src/app.zi

build/apps/taskmgr.zx: $(wildcard $(TASKMGR_DIR)/src/*.zi $(TASKMGR_DIR)/src/*.ts $(TASKMGR_DIR)/src/*.tsx) $(LIBRARY_SOURCES) $(ZIRAN_RUNTIME_SOURCES) ziran.lock Makefile
	mkdir -p $(@D)
	$(ZIRAN) bundle $(PROJECT) --root $(TASKMGR_DIR) \
		--define KRYON_HOSTED_UI --entry taskmgr__hosted:Main -o $@ $(TASKMGR_DIR)/src/hosted.zi

# These portable apps use their public package exports. Their UI sources may
# advance independently; all bundles are emitted by this host's compiler.
build/apps/gallery.zx: $(wildcard apps/gallery/*.zi apps/gallery/*.tsx) apps/gallery/ziran.toml apps/gallery/ziran.lock ziran.lock Makefile
	mkdir -p $(@D)
	$(ZIRAN) bundle $(PROJECT) --root . --define KRYON_HOSTED_UI --entry gallery:Main -o $@ apps/gallery/gallery.zi

build/apps/entity.zx: $(ENTITY_SOURCES) ziran.lock Makefile
	mkdir -p $(@D)
	$(ZIRAN) bundle $(PROJECT) --root $(ENTITY_DIR) --define KRYON_HOSTED_UI \
		--asset-dir assets=$(ENTITY_DIR)/assets --entry entity__entity_ui:main -o $@ $(ENTITY_DIR)/src/entity_ui.tsx

# The portable bundle runtime the host links, built from the locked Ziran.
.PHONY: runtime-cache-force native-build-force
runtime-cache-force:
native-build-force:
build/native-config.json: runtime-cache-force scripts/build_config.py
	CC="$(CC)" CFLAGS="$(CFLAGS)" LDFLAGS="$(LDFLAGS)" LDLIBS="$(LDLIBS)" python3 scripts/build_config.py $@
build/ziran/.toolchain: runtime-cache-force scripts/runtime_cache.py
	python3 scripts/runtime_cache.py "$(ZIRAN_ROOT)" "$(abspath build/ziran)"
build/ziran/libziran.a: ziran.lock $(ZIRAN_RUNTIME_SOURCES) build/ziran/.toolchain
	env -u DISPLAY -u WAYLAND_DISPLAY -u MAKEFLAGS -u MFLAGS -u MAKEOVERRIDES $(MAKE) -C $(ZIRAN_ROOT) BUILD_DIR=$(abspath build/ziran) $(abspath $@)

build/monocypher/monocypher.o: $(MONOCYPHER_DIR)/src/monocypher.c build/native-config.json Makefile
	mkdir -p $(@D)
	$(CC) $(CFLAGS) -I$(MONOCYPHER_DIR)/src -MD -MP -MF $@.d -MT $@ -c $< -o $@.new
	mv -f $@.new $@
build/monocypher/monocypher-ed25519.o: $(MONOCYPHER_DIR)/src/optional/monocypher-ed25519.c build/native-config.json Makefile
	mkdir -p $(@D)
	$(CC) $(CFLAGS) -I$(MONOCYPHER_DIR)/src -MD -MP -MF $@.d -MT $@ -c $< -o $@.new
	mv -f $@.new $@
-include $(MONOCYPHER_OBJECTS:%=%.d)
build/liboqs/lib/liboqs.a: ziran.lock
	cmake -S $(LIBOQS_DIR) -B build/liboqs $(LIBOQS_FLAGS) > /dev/null
	cmake --build build/liboqs --target oqs > /dev/null
build/generated/desktop/.complete: $(DESKTOP_SOURCES) ziran.toml ziran.lock build/native-config.json Makefile
	mkdir -p $(@D)
	$(ZIRAN) build $(PROJECT) --define PLATFORM_DESKTOP --target=c --emit-main --entry desktop:main -o $(@D) src/desktop.zi
	touch $@
build/werk: build/generated/desktop/.complete $(MONOCYPHER_OBJECTS) build/ziran/libziran.a build/liboqs/lib/liboqs.a native-build-force
	$(MAKE) -f scripts/native.mk SOURCE_DIR=build/generated/desktop OUTPUT=$@ \
		CC="$(CC)" LDFLAGS="$(LDFLAGS)" \
		CFLAGS="$(CFLAGS) -I$(MONOCYPHER_DIR)/src -I$(MONOCYPHER_DIR)/src/optional" \
		LDLIBS="$(NATIVE_LIBS) $(LDLIBS)" \
		NATIVE_INPUTS="build/generated/desktop/.complete $(MONOCYPHER_OBJECTS) build/ziran/libziran.a build/liboqs/lib/liboqs.a"
# The ZX shell uses its own desktop player and the same released tool payloads.
.PHONY: zx-shell zx-shell-test
build/Werkzeug.zx: $(wildcard src/*.zi src/*.tsx) $(LIBRARY_SOURCES) $(ZIRAN_RUNTIME_SOURCES) ziran.toml ziran.lock Makefile
	mkdir -p $(@D)
	$(ZIRAN) bundle $(PROJECT) --define KRYON_HOSTED_UI --define WERK_HOSTED_SHELL \
		--entry werk:WerkHostedMain -o $@.new src/werk.zi
	mv -f $@.new $@
build/generated/zx-player/werk_zx_identity.c: build/Werkzeug.zx
	mkdir -p $(@D)
	printf 'const char *werk_zx_shell_sha256(void) { return "%s"; }\n' "$$(sha256sum $< | cut -d ' ' -f 1)" > $@.new
	cmp -s $@.new $@ || mv -f $@.new $@
	rm -f $@.new
build/generated/zx-player/.complete: $(wildcard src/*.zi src/*.tsx) $(LIBRARY_SOURCES) $(ZIRAN_RUNTIME_SOURCES) $(ENTITY_SOURCES) ziran.toml ziran.lock build/native-config.json Makefile
	mkdir -p $(@D)
	$(ZIRAN) build $(PROJECT) --target=c --emit-main --define PLATFORM_DESKTOP --define WERK_ZX_PLAYER \
		--entry werk_zx_player:main -o $(@D) src/werk_zx_player.zi
	touch $@
build/werk-zx-player: build/Werkzeug.zx build/generated/zx-player/werk_zx_identity.c build/generated/zx-player/.complete $(MONOCYPHER_OBJECTS) build/ziran/libziran.a build/liboqs/lib/liboqs.a native-build-force
	$(MAKE) -f scripts/native.mk SOURCE_DIR=build/generated/zx-player OUTPUT=$@ \
		CC="$(CC)" LDFLAGS="$(LDFLAGS)" \
		CFLAGS="$(CFLAGS) -I$(MONOCYPHER_DIR)/src -I$(MONOCYPHER_DIR)/src/optional" \
		LDLIBS="$(NATIVE_LIBS) $(shell pkg-config --libs glib-2.0) $(shell pkg-config --libs opus 2>/dev/null || printf '%s' '-l:libopus.so.0') -ldl $(LDLIBS)" \
		NATIVE_INPUTS="build/generated/zx-player/.complete $(MONOCYPHER_OBJECTS) build/ziran/libziran.a build/liboqs/lib/liboqs.a"
zx-shell-test: zx-shell
	build/werk-zx-player --check build/Werkzeug.zx
	! build/werk-zx-player --check build/apps/apps.zx
	WERK_TEST_BINARY="$(abspath build/werk-zx-player)" WERK_TEST_ASSETS="$(abspath build)" \
		WERK_APPS_TEST_OUTPUT="$(abspath build/zx-apps-gui-test)" KRYON_APP_DATA="$(abspath build/zx-apps-gui-test/kryon-data)" \
		python3 scripts/private-display.py python3 scripts/apps_gui_test.py

build/pfp.webp: assets/app/pfp.webp
	cp $< $@
# Launcher artwork for the bundled tools, beside the host like pfp.webp.
TOOL_ICONS := $(wildcard assets/tools/*.webp assets/tools/*.png)
zx-shell: build/Werkzeug.zx build/werk-zx-player build/pfp.webp $(TOOL_ICONS:assets/%=build/%) apps
build/tools/%: assets/tools/%
	mkdir -p $(@D)
	cp $< $@
gui: build/werk build/pfp.webp $(TOOL_ICONS:assets/%=build/%) apps
preview: gui
# Recursive stages keep the heavier local suites sequential even with make -j.
verify:
	$(MAKE) -j1 test
	$(MAKE) -j1 gui-smoke
	$(MAKE) -j1 gui-test
	$(MAKE) -j1 zx-shell-test
run: preview
	./build/werk

source-check:
	python3 scripts/source_check.py
	$(ZIRAN) fmt --check $(filter %.zi,$(SOURCES)) tests/*.zi
core-test ziran-core-test:
	sh scripts/ziran_core_test.sh "$(ZIRAN)"
pass-state-test:
	sh scripts/pass_state_test.sh "$(ZIRAN)"
app-logic-test:
	sh scripts/app_logic_test.sh "$(ZIRAN)"
cli-test: cli
	sh scripts/cli_test.sh ./pass
lesspass-compat-test: cli
	python3 scripts/lesspass_compat_test.py --cli ./pass
entity-account-test: build/liboqs/lib/liboqs.a
	ZIRAN_BIN=$(ZIRAN) python3 scripts/entity_account_test.py
.PHONY: android-sdk-install-test
android-sdk-install-test:
	python3 scripts/install_android_sdk_test.py
test: source-check core-test pass-state-test app-logic-test cli-test lesspass-compat-test entity-account-test android-sdk-install-test android-apk-check-test android-startup-test runtime-cache-test gallery-test

.PHONY: android-startup-test
android-startup-test:
	python3 scripts/android_startup_test.py
.PHONY: android-apk-check-test
android-apk-check-test:
	python3 scripts/android_apk_check_test.py
.PHONY: runtime-cache-test
runtime-cache-test:
	python3 scripts/runtime_cache_test.py
gui-smoke: gui
	sh scripts/gui_smoke.sh
gui-test: gui
	python3 scripts/private-display.py python3 scripts/apps_gui_test.py
	python3 scripts/private-display.py python3 scripts/calendar_taskmgr_gui_test.py
	sh scripts/werk_gui_test.sh
	python3 scripts/private-display.py python3 scripts/workbook_gui_test.py
	WERK_TEST_ZIRAN="$(ZIRAN)" python3 scripts/private-display.py python3 scripts/launcher_gui_test.py
	sh scripts/migration_test.sh
	python3 -I scripts/auth_command_test.py
	python3 scripts/private-display.py python3 scripts/auth_gui_test.py

# The bundle runtime for the browser, built from the locked Ziran.
WEB_AR ?= $(dir $(WEB_CC))emar
build/web-runtime/.toolchain: runtime-cache-force scripts/runtime_cache.py
	python3 scripts/runtime_cache.py "$(ZIRAN_ROOT)" "$(abspath build/web-runtime)"
build/web-runtime/libziran.a: Makefile ziran.lock build/web-runtime/.toolchain
	env -u DISPLAY -u WAYLAND_DISPLAY -u MAKEFLAGS -u MFLAGS -u MAKEOVERRIDES $(MAKE) -C $(ZIRAN_ROOT) BOOTSTRAP=0 BUILD_DIR=$(abspath build/web-runtime) \
		GEN_ZI2C=$(ZIRAN_ROOT)/build/bin/zi2c BOOTSTRAP_BIN=$(ZIRAN_ROOT)/build/bootstrap/bin/zi2c \
		CC=$(WEB_CC) AR=$(WEB_AR) OBJCOPY=true CFLAGS=-O2 $(abspath $@)
build/generated/browser/.complete: $(wildcard src/*.zi src/*.tsx) $(wildcard $(WORKBOOK_DIR)/src/*.zi $(WORKBOOK_DIR)/src/*.tsx) $(wildcard $(TASKMGR_DIR)/src/*.zi $(TASKMGR_DIR)/src/*.ts $(TASKMGR_DIR)/src/*.tsx) $(CRYPTO_SOURCES) $(LIBRARY_SOURCES) ziran.toml ziran.lock
	rm -rf $(@D)
	mkdir -p $(@D)
	$(ZIRAN) build $(PROJECT) --define PLATFORM_WEB --target-os web --target-cpu wasm32 --target=c -o $(@D) src/browser.zi
	touch $@
build/web-app/index.js: build/generated/browser/.complete build/web-runtime/libziran.a $(PORTABLE_BUNDLES) build/pfp.webp $(TOOL_ICONS) assets/app/icon.png assets/fonts/NotoSans-Regular.ttf
	mkdir -p $(@D)
	$(WEB_CC) -O2 -Wno-parentheses-equality -I$(ZIRAN_ROOT)/include -iquote build/generated/browser build/generated/browser/*.c \
		build/web-runtime/libziran.a \
		--js-library $(ZIRAN_ROOT)/web/ziran_web.js -sEXPORTED_RUNTIME_METHODS=FS,IDBFS -lidbfs.js \
		-sASYNCIFY -sALLOW_MEMORY_GROWTH=1 -sSTACK_SIZE=16777216 -sASYNCIFY_STACK_SIZE=1048576 -sENVIRONMENT=web \
		--embed-file assets/fonts/NotoSans-Regular.ttf@/kryon-font.ttf \
		$(foreach bundle,$(PORTABLE_BUNDLES),--embed-file $(bundle)@/apps/$(notdir $(bundle))) --embed-file build/pfp.webp@/pfp.webp --embed-file assets/tools@/tools --embed-file assets/app/icon.png@/icon.png -o $@
build/web-app/index.html: build/web-app/index.js web/site/index.html
	cp web/site/index.html $@
build/generated/worker/.complete: src/service_worker.zi ziran.toml ziran.lock
	rm -rf $(@D)
	mkdir -p $(@D)
	$(ZIRAN) build $(PROJECT) --target=c -o $(@D) src/service_worker.zi
	touch $@
build/web-app/sw.js: build/generated/worker/.complete
	$(WEB_CC) -O2 -I$(ZIRAN_ROOT)/include -iquote build/generated/worker build/generated/worker/*.c \
		--js-library $(ZIRAN_ROOT)/web/ziran_web.js -sENVIRONMENT=worker -sNO_EXIT_RUNTIME=1 \
		-sSINGLE_FILE=1 -sWASM_ASYNC_COMPILATION=0 -o $@
web-canvas: build/web-app/index.html build/web-app/sw.js
web site: web-canvas
	./web/build.sh
web-smoke: site
	bash scripts/web_smoke.sh

# CMake emits JNI and foreign ABI types separately for each Android ABI.
android-debug: portable-apps
	cd droid && env WERK_ZIRAN_COMMAND="$(ZIRAN)" KRYON_DIR="$(KRYON_DIR)" ZIRAN_ROOT="$(ZIRAN_ROOT)" LIBOQS_DIR="$(LIBOQS_DIR)" MONOCYPHER_DIR="$(MONOCYPHER_DIR)" ./gradlew assembleDebug -Pabi=$(ANDROID_ABIS) -PsplitApks=true $(GRADLE_ARGS)
	mkdir -p build
	cp droid/app/build/outputs/apk/debug/app-universal-debug.apk build/werk-android-debug.apk
	python3 scripts/android_apk_check.py build/werk-android-debug.apk
	cp droid/app/build/outputs/apk/debug/app-arm64-v8a-debug.apk build/werk-android-arm64-v8a-debug.apk
	cp droid/app/build/outputs/apk/debug/app-armeabi-v7a-debug.apk build/werk-android-armeabi-v7a-debug.apk
android-emulator: portable-apps
	cd droid && env WERK_ZIRAN_COMMAND="$(ZIRAN)" KRYON_DIR="$(KRYON_DIR)" ZIRAN_ROOT="$(ZIRAN_ROOT)" LIBOQS_DIR="$(LIBOQS_DIR)" MONOCYPHER_DIR="$(MONOCYPHER_DIR)" ./gradlew assembleDebug -Pabi=x86_64 $(GRADLE_ARGS)
	mkdir -p build
	cp droid/app/build/outputs/apk/debug/app-debug.apk build/werk-android-emulator.apk
	python3 scripts/android_apk_check.py build/werk-android-emulator.apk
android-release: portable-apps
	cd droid && env WERK_ZIRAN_COMMAND="$(ZIRAN)" KRYON_DIR="$(KRYON_DIR)" ZIRAN_ROOT="$(ZIRAN_ROOT)" LIBOQS_DIR="$(LIBOQS_DIR)" MONOCYPHER_DIR="$(MONOCYPHER_DIR)" ./gradlew assembleRelease -Pabi=$(ANDROID_ABIS) -PsplitApks=true $(GRADLE_ARGS)
.PHONY: android-bundle
android-bundle: portable-apps
	cd droid && env WERK_ZIRAN_COMMAND="$(ZIRAN)" KRYON_DIR="$(KRYON_DIR)" ZIRAN_ROOT="$(ZIRAN_ROOT)" LIBOQS_DIR="$(LIBOQS_DIR)" MONOCYPHER_DIR="$(MONOCYPHER_DIR)" ./gradlew bundleRelease -Pabi=$(ANDROID_ABIS) $(GRADLE_ARGS)
	cp droid/app/build/outputs/bundle/release/app-release.aab build/werk-$(shell cat VERSION).aab
.PHONY: android-fdroid
# F-Droid compares this source build with the signed upstream release.
android-fdroid:
	$(MAKE) android-release GRADLE_ARGS="$(GRADLE_ARGS) -PfDroidBuild=true"
	mkdir -p build/fdroid
	cp droid/app/build/outputs/apk/release/app-universal-release-unsigned.apk build/fdroid/werk.apk
	python3 scripts/android_apk_check.py build/fdroid/werk.apk
android-smoke:
	bash scripts/android_smoke.sh
android-input-test:
	$(MAKE) android-profile-test
	$(MAKE) workbook-android-test
	$(MAKE) gallery-android-test
.PHONY: android-profile-test workbook-android-test gallery-android-test
android-profile-test:
	python3 scripts/android_input_test.py
workbook-android-test:
	python3 scripts/workbook_android_test.py
gallery-android-test:
	python3 scripts/android_gallery_test.py

check-package-urls:
	bash scripts/check_package_urls.sh
e2e: check-package-urls test gui-smoke gui-test web-smoke android-debug

install: install-cli install-gui
install-cli: cli
	mkdir -p $(BIN_DIR)
	install -m 0755 pass $(BIN_DIR)/pass
install-gui: gui
	mkdir -p "$(BIN_DIR)" "$(DATA_DIR)/applications" "$(DATA_DIR)/icons/hicolor/512x512/apps"
	install -d -m 0700 "$(LIB_DIR)" "$(LIB_DIR)/apps"
	install -m 0755 build/werk "$(BIN_DIR)/werk.new"
	mv -f "$(BIN_DIR)/werk.new" "$(BIN_DIR)/werk"
	install -m 0600 $(APP_BUNDLES) "$(LIB_DIR)/apps/"
	install -m 0644 build/pfp.webp "$(LIB_DIR)/pfp.webp"
	install -d -m 0755 "$(LIB_DIR)/tools"
	install -m 0644 $(TOOL_ICONS) "$(LIB_DIR)/tools/"
	python3 scripts/install-launchers.py --data-dir "$(DATA_DIR)" --bin-dir "$(BIN_DIR)" $(if $(filter-out $(HOME),$(DESKTOP_DIR)),--desktop-dir "$(DESKTOP_DIR)")
	@if command -v update-desktop-database >/dev/null; then update-desktop-database "$(DATA_DIR)/applications"; fi
uninstall-cli:
	rm -f $(BIN_DIR)/pass
uninstall-gui:
	python3 scripts/install-launchers.py --data-dir "$(DATA_DIR)" $(if $(filter-out $(HOME),$(DESKTOP_DIR)),--desktop-dir "$(DESKTOP_DIR)") --uninstall
	rm -f $(BIN_DIR)/werk
	rm -rf $(LIB_DIR)
package-deb: gui
	./scripts/package-deb.sh
package-appimage: gui
	./scripts/package-appimage.sh

.PHONY: gallery-test gallery-gui-test
gallery-test:
	rm -rf build/gallery-test-generated
	mkdir -p build/gallery-test-generated
	$(ZIRAN) build $(PROJECT) --root . --module-path tests --target=c --entry gallery_test:Check -o build/gallery-test-generated tests/gallery_test.zi
	printf '%s\n' '#include "gallery_test.h"' 'int main(void) { return Check(); }' > build/gallery-test-generated/main.c
	$(CC) -std=c11 -O2 -I$(ZIRAN_ROOT)/include -Ibuild/gallery-test-generated $$(find build/gallery-test-generated -name '*.c' -print) -o build/gallery-test
	python3 scripts/gallery_gui_test.py --behavioral-only
gallery-gui-test: gui gallery-test
	python3 scripts/private-display.py dbus-run-session -- python3 scripts/gallery_gui_test.py

ZIRAN ?= $(abspath ../../../ziran)
BUILD_DIR ?= $(CURDIR)/build
TOOLS := pass calculator clock calendar gallery
VERSION_CODE ?= 23

.PHONY: all check guests linux android web taskmgr taskmgr-android workbook auth setup
all: guests workbook
	mkdir -p $(BUILD_DIR)
	$(ZIRAN) build app.tsx --target zx -o $(BUILD_DIR)/werkzeug.zx

setup:
	for app in . ../auth ../taskmgr ../../kryon/workbook; do (cd $$app && $(ZIRAN) install) || exit 1; done
	sh packaging/link-sdk.sh

check: guests taskmgr taskmgr-android workbook
	$(ZIRAN) check app.tsx
	$(ZIRAN) check android.tsx
	$(ZIRAN) check linux.tsx
	$(ZIRAN) check web.tsx
	$(ZIRAN) check apps/pass/cli.ts

linux: guests taskmgr workbook
	mkdir -p $(BUILD_DIR)
	$(ZIRAN) build linux.tsx --target native -o $(BUILD_DIR)/werk
	$(ZIRAN) build apps/pass/cli.ts --target native -o $(BUILD_DIR)/pass

android: guests taskmgr-android workbook
	sh packaging/android/build.sh debug android.tsx $(BUILD_DIR)/werkzeug.apk $(VERSION_CODE)

web: guests
	sh packaging/web/build.sh $(BUILD_DIR)/werkzeug-web

taskmgr:
	mkdir -p build
	$(ZIRAN) build ../taskmgr/src/app.tsx --target zx -o $(CURDIR)/build/taskmgr.zx.bin

taskmgr-android:
	mkdir -p build
	$(ZIRAN) build ../taskmgr/src/android.tsx --target zx -o $(CURDIR)/build/taskmgr-android.zx.bin

workbook:
	mkdir -p build
	$(ZIRAN) build ../../kryon/workbook/src/guest.tsx --target zx -o $(CURDIR)/build/workbook.zx.bin

auth:
	mkdir -p build
	$(ZIRAN) build ../auth/src/app.tsx --target zx -o $(CURDIR)/build/auth.zx.bin

guests: auth
	set -e; for tool in $(TOOLS); do \
	  $(ZIRAN) build apps/$$tool/app.tsx --target zx -o build/$$tool.zx.bin; \
	  rm -f build/$$tool.zx.bin.d.ts; \
	done

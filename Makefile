ZIRAN ?= $(abspath ../../../ziran)
AUTH_DIR ?= ../auth
AUTH_BUILD_DIR ?= $(abspath $(AUTH_DIR)/build)
BUILD_DIR ?= $(CURDIR)/build
TOOLS := pass calculator clock calendar gallery

.PHONY: all check guests linux taskmgr workbook
all: guests
	mkdir -p $(BUILD_DIR)
	$(ZIRAN) build app.tsx --target zx -o $(BUILD_DIR)/werkzeug.zx

check: guests
	$(ZIRAN) check app.tsx

linux: guests taskmgr workbook
	mkdir -p $(BUILD_DIR)
	$(ZIRAN) build linux.tsx --target native -o $(BUILD_DIR)/werk

taskmgr:
	mkdir -p build
	cp modules/waozi-apps/taskmgr/taskmgr.zx build/taskmgr.zx.bin

workbook:
	mkdir -p build
	cp modules/kryon/workbook/guest.zx build/workbook.zx.bin

guests:
	mkdir -p build
	set -e; for tool in $(TOOLS); do \
	  $(ZIRAN) build apps/$$tool/app.tsx --target zx -o build/$$tool.zx.bin; \
	  rm -f build/$$tool.zx.bin.d.ts; \
	done
	$(MAKE) -C $(AUTH_DIR) ZIRAN=$(ZIRAN) BUILD_DIR=$(AUTH_BUILD_DIR)
	cp $(AUTH_BUILD_DIR)/auth.zx build/auth.zx.bin

ZIRAN ?= $(abspath ../../../ziran)
AUTH_DIR ?= ../auth
AUTH_BUILD_DIR ?= $(abspath $(AUTH_DIR)/build)
TASKMGR_DIR ?= ../taskmgr
TASKMGR_BUILD_DIR ?= $(abspath $(TASKMGR_DIR)/build)
BUILD_DIR ?= $(CURDIR)/build
TOOLS := pass calculator clock calendar gallery

.PHONY: all check guests linux taskmgr
all: guests
	mkdir -p $(BUILD_DIR)
	$(ZIRAN) build app.tsx --target zx -o $(BUILD_DIR)/werkzeug.zx

check: guests
	$(ZIRAN) check app.tsx

linux: guests taskmgr
	mkdir -p $(BUILD_DIR)
	$(ZIRAN) build linux.tsx --target native -o $(BUILD_DIR)/werk

taskmgr:
	mkdir -p build
	$(MAKE) -C $(TASKMGR_DIR) ZIRAN=$(ZIRAN) BUILD_DIR=$(TASKMGR_BUILD_DIR)
	cp $(TASKMGR_BUILD_DIR)/taskmgr.zx build/taskmgr.zx.bin

guests:
	mkdir -p build
	set -e; for tool in $(TOOLS); do \
	  $(ZIRAN) build apps/$$tool/app.tsx --target zx -o build/$$tool.zx.bin; \
	done
	$(MAKE) -C $(AUTH_DIR) ZIRAN=$(ZIRAN) BUILD_DIR=$(AUTH_BUILD_DIR)
	cp $(AUTH_BUILD_DIR)/auth.zx build/auth.zx.bin

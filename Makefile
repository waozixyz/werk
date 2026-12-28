ZIRAN ?= $(abspath ../../ziran/ziran/ziran)
BUILD_DIR ?= $(CURDIR)/build
TOOLS := pass calculator calendar gallery
VERSION_CODE ?= 24

.PHONY: all check guests linux android web taskmgr taskmgr-android workbook auth setup clock clock-provider
all: guests workbook
	mkdir -p $(BUILD_DIR)
	$(ZIRAN) build app.tsx --target zx -o $(BUILD_DIR)/werkzeug.zx

setup: clock-provider
	for app in . ../auth ../taskmgr ../../kryon/clock ../../kryon/workbook; do (cd $$app && $(ZIRAN) install) || exit 1; done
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
	$(RM) $(BUILD_DIR)/werkzeug-web.* $(BUILD_DIR)/werkzeug-web-*
	sh packaging/web/build.sh $(BUILD_DIR)/werkzeug-web

taskmgr:
	mkdir -p build
	$(ZIRAN) build ../taskmgr/src/app.tsx --target zx -o $(CURDIR)/build/taskmgr.zx.bin
	$(RM) $(CURDIR)/build/taskmgr.zx.bin.d.ts

taskmgr-android:
	mkdir -p build
	$(ZIRAN) build ../taskmgr/src/android.tsx --target zx -o $(CURDIR)/build/taskmgr-android.zx.bin
	$(RM) $(CURDIR)/build/taskmgr-android.zx.bin.d.ts

workbook:
	mkdir -p build
	$(ZIRAN) build ../../kryon/workbook/src/guest.tsx --target zx -o $(CURDIR)/build/workbook.zx.bin
	$(RM) $(CURDIR)/build/workbook.zx.bin.d.ts

auth:
	mkdir -p build
	$(ZIRAN) build ../auth/src/app.tsx --target zx -o $(CURDIR)/build/auth.zx.bin
	$(RM) $(CURDIR)/build/auth.zx.bin.d.ts

clock-provider:
	mkdir -p build/clock-provider
	cp ../../kryon/clock/provider/clock/* build/clock-provider/

clock: clock-provider
	$(ZIRAN) build ../../kryon/clock/src/guest.tsx --target zx -o $(CURDIR)/build/clock.zx.bin
	$(RM) $(CURDIR)/build/clock.zx.bin.d.ts

guests: auth clock
	set -e; for tool in $(TOOLS); do \
	  $(ZIRAN) build apps/$$tool/app.tsx --target zx -o build/$$tool.zx.bin; \
	  rm -f build/$$tool.zx.bin.d.ts; \
	done

.PHONY: version-code
version-code:
	@echo $(VERSION_CODE)

.PHONY: site deploy-site
site: web
	python3 packaging/web/site.py "$(BUILD_DIR)" "$(ZIRAN)"

deploy-site: site
	set -eu; pages=$$(mktemp -d); trap 'rm -rf "$$pages"' EXIT; \
	unzip -q "$(BUILD_DIR)/werkzeug-site.zip" -d "$$pages"; \
	npm exec --yes --package=wrangler@4.152.0 -- wrangler pages deploy "$$pages" \
	  --project-name=pass --branch=master --commit-hash="$$(git rev-parse HEAD)"

# Uses the Linux CLI binaries and Auth guest from make linux.
.PHONY: test-repeat-upgrade
test-repeat-upgrade:
	$(ZIRAN) build tests/identity-migration.ts --target native -o build/test-identity-migration
	$(ZIRAN) build tests/pass-migration.ts --target native -o build/test-pass-migration
	sh tests/repeat-upgrade.sh

# Uses build/werk and the local node built in ../mesh-server.
.PHONY: test-mesh-pair
test-mesh-pair:
	$(ZIRAN) build tests/link-qr.ts --target native -o build/test-link-qr
	sh tests/mesh-pair.sh

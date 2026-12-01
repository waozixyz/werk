# Called after Ziran has emitted/pruned the complete source set.
.DEFAULT_GOAL := native
.PHONY: native
native: $(OUTPUT)

GENERATED_SOURCES := $(sort $(wildcard $(SOURCE_DIR)/*.c))
OBJECTS := $(GENERATED_SOURCES:$(SOURCE_DIR)/%.c=$(SOURCE_DIR)/.native-objects/%.c.o)

$(OUTPUT): $(OBJECTS) $(NATIVE_INPUTS) build/native-config.json scripts/native.mk
	$(CC) $(CFLAGS) $(LDFLAGS) $(OBJECTS) $(LDLIBS) -o $@.new
	mv -f $@.new $@

$(SOURCE_DIR)/.native-objects/%.c.o: $(SOURCE_DIR)/%.c build/native-config.json scripts/native.mk
	mkdir -p $(@D)
	$(CC) $(CFLAGS) -I$(SOURCE_DIR) -MD -MP -MF $@.d.new -MT $@ -c $< -o $@.new
	mv -f $@.d.new $@.d
	mv -f $@.new $@

-include $(OBJECTS:%=%.d)

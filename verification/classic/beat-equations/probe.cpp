// Standalone, single-threaded probe linked to the pinned projectM parser and evaluator.
#include "PresetFileParser.hpp"
#include "projectm-eval.h"
#include <cstdio>
#include <string>

extern "C" void projectm_eval_memory_host_lock_mutex() {}
extern "C" void projectm_eval_memory_host_unlock_mutex() {}

int main(int argc, char** argv) {
    if (argc != 3) return 1;
    libprojectM::MilkdropPreset::PresetFileParser preset;
    if (!preset.Read(argv[1])) return 2;
    auto code = preset.GetCode("per_frame_");
    const std::string mode(argv[2]);
    const auto split = code.find("is_\nbeat");
    if (split == std::string::npos) return 3;
    if (mode == "joined") code.erase(split + 3, 1);
    else if (mode == "prefix") code.resize(code.rfind(';', split) + 1);
    else if (mode != "original") return 4;
    auto ctx = projectm_eval_context_create(nullptr, nullptr);
    auto program = projectm_eval_code_compile(ctx, code.c_str());
    if (!program) {
        int line{}, column{};
        auto error = projectm_eval_get_error(ctx, &line, &column);
        std::printf("rejected\t%d\t%d\t%s\n", line, column, error ? error : "");
    } else {
        for (int frame = 1; frame <= 120; ++frame) {
            auto reg = [&](const char* key) -> double& {
                return *projectm_eval_context_register_variable(ctx, key);
            };
            reg("fps") = 60;
            reg("time") = frame / 60.0;
            reg("frame") = frame;
            reg("bass") = frame % 19 == 0 ? 3.0 : 0.125;
            reg("mid") = 0.25;
            reg("treb") = 0.5;
            projectm_eval_code_execute(program);
            std::printf("%d\t%.17g\t%.17g\t%.17g\t%.17g\n", frame,
                        reg("beat"), reg("is_beat"), reg("index"), reg("k1"));
        }
        projectm_eval_code_destroy(program);
    }
    projectm_eval_context_destroy(ctx);
}

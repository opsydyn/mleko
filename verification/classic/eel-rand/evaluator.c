#include <stdio.h>
#include <projectm-eval.h>

void projectm_eval_memory_host_lock_mutex(void) {}
void projectm_eval_memory_host_unlock_mutex(void) {}

int main(void) {
    double registers[100] = {0};
    projectm_eval_mem_buffer memory = projectm_eval_memory_buffer_create();
    struct projectm_eval_context* ctx = projectm_eval_context_create(memory, &registers);
    const char* expressions[] = {"rand();", "rand(1,2);", "rand(1);", "rand(-2);", "rand(2.9);",
                                 "if(0,rand(100),rand(100));", "rand(100)/rand(20);", "rand(100)%rand(20);"};
    for (unsigned i = 0; i < sizeof(expressions)/sizeof(expressions[0]); i++) {
        struct projectm_eval_code* code = projectm_eval_code_compile(ctx, expressions[i]);
        if (!code) printf("%s rejected\n", expressions[i]);
        else {
            printf("%s %.17g\n", expressions[i], projectm_eval_code_execute(code));
            projectm_eval_code_destroy(code);
        }
    }
    struct projectm_eval_code* code = projectm_eval_code_compile(ctx, "rand(1);");
    if (!code) return 1;
    for (int draw = 9; draw <= 626; draw++) {
        double value = projectm_eval_code_execute(code);
        if (draw >= 623) printf("draw %d %.17g\n", draw, value);
    }
    projectm_eval_code_destroy(code);
    projectm_eval_context_destroy(ctx);
    projectm_eval_memory_buffer_destroy(memory);
    return 0;
}

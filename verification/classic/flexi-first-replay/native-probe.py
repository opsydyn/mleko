from pathlib import Path
import sys
root = Path(sys.argv[1]) / "src/libprojectM/MilkdropPreset"
p = root / "MilkdropPreset.cpp"
s = p.read_text().replace("(frame != 47 && frame != 48)", "frame != 1").replace("(frame == 47 || frame == 48)", "frame == 1")
p.write_text(s)
p = root / "PerPixelMesh.cpp"
s = p.read_text()
marker = "            glDrawArrays(GL_TRIANGLES, 0, trianglesQueued * 3);"
assert s.count(marker) == 1
p.write_text("#include <cstdio>\n"+s.replace(marker,'''            static bool first = true;
            if (first) {
                first = false;
                GLint program, active, count, framebuffer;
                glGetIntegerv(GL_CURRENT_PROGRAM, &program);
                glGetIntegerv(GL_ACTIVE_TEXTURE, &active);
                glGetIntegerv(GL_DRAW_FRAMEBUFFER_BINDING, &framebuffer);
                glGetProgramiv(program, GL_ACTIVE_UNIFORMS, &count);
                std::fprintf(stderr,"FIRST_WARP program=%d framebuffer=%d\\n", program, framebuffer);
                for (GLint i=0; i<count; ++i) {
                    char name[256]; GLsizei len; GLint size; GLenum type;
                    glGetActiveUniform(program,i,sizeof(name),&len,&size,&type,name);
                    if (type != GL_SAMPLER_2D && type != GL_SAMPLER_3D) continue;
                    GLint unit,texture,sampler,width,height;
                    glGetUniformiv(program,glGetUniformLocation(program,name),&unit);
                    glActiveTexture(GL_TEXTURE0+unit);
                    GLenum target = type == GL_SAMPLER_2D ? GL_TEXTURE_2D : GL_TEXTURE_3D;
                    glGetIntegerv(type == GL_SAMPLER_2D ? GL_TEXTURE_BINDING_2D : GL_TEXTURE_BINDING_3D,&texture);
                    glGetIntegerv(GL_SAMPLER_BINDING,&sampler);
                    glGetTexLevelParameteriv(target,0,GL_TEXTURE_WIDTH,&width);
                    glGetTexLevelParameteriv(target,0,GL_TEXTURE_HEIGHT,&height);
                    std::fprintf(stderr,"FIRST_WARP %s unit=%d texture=%d sampler=%d size=%dx%d\\n",name,unit,texture,sampler,width,height);
                }
                glActiveTexture(active);
            }
'''+marker))

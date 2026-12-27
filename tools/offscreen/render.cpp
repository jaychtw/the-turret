// Native offscreen target. Framebuffer zero is not backed by a drawable in CGL.
#define GL_SILENCE_DEPRECATION
#include <OpenGL/OpenGL.h>
#include <OpenGL/gl3.h>
#include <cstdio>
#include <cstdlib>
#include <cstring>
extern "C" int beginFrame(int w,int h){
 CGLPixelFormatAttribute a[]={kCGLPFAOpenGLProfile,(CGLPixelFormatAttribute)kCGLOGLPVersion_3_2_Core,kCGLPFAAllowOfflineRenderers,(CGLPixelFormatAttribute)0};
 CGLPixelFormatObj pf;GLint n=0;CGLContextObj ctx;
 if(CGLChoosePixelFormat(a,&pf,&n)||!n||CGLCreateContext(pf,0,&ctx)||CGLSetCurrentContext(ctx))return 0;
 CGLReleasePixelFormat(pf);fprintf(stderr,"Offline %s • %s\n",glGetString(GL_RENDERER),glGetString(GL_VERSION));
 GLuint f,attachments[2];glGenFramebuffers(1,&f);glBindFramebuffer(GL_FRAMEBUFFER,f);glGenRenderbuffers(2,attachments);
 for(int i=0;i<2;i++){glBindRenderbuffer(GL_RENDERBUFFER,attachments[i]);glRenderbufferStorage(GL_RENDERBUFFER,i?GL_DEPTH24_STENCIL8:GL_RGBA8,w,h);
 glFramebufferRenderbuffer(GL_FRAMEBUFFER,i?GL_DEPTH_STENCIL_ATTACHMENT:GL_COLOR_ATTACHMENT0,GL_RENDERBUFFER,attachments[i]);}
 glBindRenderbuffer(GL_RENDERBUFFER,0);glEnable(GL_PROGRAM_POINT_SIZE);glEnable(GL_TEXTURE_CUBE_MAP_SEAMLESS);glViewport(0,0,w,h);
 return glCheckFramebufferStatus(GL_FRAMEBUFFER)==GL_FRAMEBUFFER_COMPLETE?f:0;
}
extern "C" void putShader(GLuint s,const char *v){glShaderSource(s,1,&v,0);}
extern "C" void flip(unsigned char *p,int w,int h){
 int stride=4*w; auto temp=(unsigned char*)malloc(stride);
 for(int y=0;y<h/2;y++){auto a=p+y*stride,b=p+(h-y-1)*stride;memcpy(temp,a,stride);memcpy(a,b,stride);memcpy(b,temp,stride);}free(temp);
}

apply(from = file("plugins.gradle"))
allprojects {
    repositories {
        maven("https://storage.googleapis.com/download.flutter.io") { content { includeGroup("io.flutter") } }
        maven("https://maven.aliyun.com/repository/google") { content { includeGroupByRegex("androidx[.].*"); includeGroupByRegex("com[.]google[.].*"); includeGroupByRegex("com[.]android.*") } }
        mavenCentral { content { excludeGroupByRegex("androidx[.].*") } }
        google()
        mavenCentral()
    }
}

val newBuildDir: Directory =
    rootProject.layout.buildDirectory
        .dir("../../build")
        .get()
rootProject.layout.buildDirectory.value(newBuildDir)

subprojects {
    val newSubprojectBuildDir: Directory = newBuildDir.dir(project.name)
    project.layout.buildDirectory.value(newSubprojectBuildDir)
}
subprojects {
    project.evaluationDependsOn(":app")
}

tasks.register<Delete>("clean") {
    delete(rootProject.layout.buildDirectory)
}

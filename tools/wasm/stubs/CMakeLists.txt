# Stand-ins for core libraries that have no browser equivalent.
# doctrenderer stays header-only: its symbols are unresolved at link time
# (ERROR_ON_UNDEFINED_SYMBOLS=0) and reaching them aborts the conversion.
add_library(doctrenderer INTERFACE)
# kernel_network: a real no-network implementation, so a document with a
# linked (remote) picture still opens, with the picture missing.
add_library(kernel_network STATIC "${CMAKE_CURRENT_LIST_DIR}/kernel_network.cpp")
target_include_directories(kernel_network PRIVATE "${EO_CORE_DIR}")

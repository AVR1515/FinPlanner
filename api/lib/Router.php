<?php
class Router {
    private array $routes = [];
    public function add(string $method, string $pattern, callable $fn): void {
        $re = '#^' . preg_replace('#\{(\w+)\}#', '(?P<$1>[^/]+)', $pattern) . '$#';
        $this->routes[] = [$method, $re, $fn];
    }
    public function get(string $p, callable $f): void { $this->add('GET', $p, $f); }
    public function post(string $p, callable $f): void { $this->add('POST', $p, $f); }
    public function put(string $p, callable $f): void { $this->add('PUT', $p, $f); }
    public function delete(string $p, callable $f): void { $this->add('DELETE', $p, $f); }
    public function dispatch(string $method, string $path) {
        foreach ($this->routes as [$m, $re, $fn]) {
            if ($m === $method && preg_match($re, $path, $mm)) {
                return $fn(array_filter($mm, 'is_string', ARRAY_FILTER_USE_KEY));
            }
        }
        throw new ApiError('Ruta no encontrada: ' . $method . ' ' . $path, 404);
    }
}

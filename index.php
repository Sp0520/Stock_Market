<?php
// Indian Stock Market Platform - Route to HTML5, CSS, JS React SPA
if (function_exists('header_remove')) {
    @header_remove('X-Powered-By');
}

$distIndex = __DIR__ . '/client/dist/index.html';

if (file_exists($distIndex)) {
    $content = file_get_contents($distIndex);
    $content = str_replace('./assets/', 'client/dist/assets/', $content);
    $content = str_replace('href="/assets/', 'href="client/dist/assets/', $content);
    $content = str_replace('src="/assets/', 'src="client/dist/assets/', $content);
    $content = str_replace('./favicon.svg', 'client/dist/favicon.svg', $content);
    $content = str_replace('./manifest.json', 'client/dist/manifest.json', $content);
    $content = str_replace('./icons.svg', 'client/dist/icons.svg', $content);
    $content = str_replace('./sw.js', 'client/dist/sw.js', $content);
    echo $content;
} else {
    header("Location: login.php");
    exit();
}

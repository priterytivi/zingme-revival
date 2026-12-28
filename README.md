Đây là một dự án hồi sinh nền tảng mạng xã hội ZingMe do VNG từng sáng lập ra, do nền tảng mạng xã hội này đã chính thức ngừng hoạt động từ năm 2020 nên tôi đã quyết định mang nền tảng mạng xã hội này quay trở lại bằng cách tạo ra đoạn code này và vá lại phiên bản 1.1

Đây là danh sách những gì nó đã hoạt động và chưa hoạt động (Update 29/12/2026):

✅ Đã hoạt động:
- Tạo tài khoản và đăng nhập 
- Đăng bình luận 
- Đăng bài
- Thả like
- Chat riêng được cho nhau
- Đăng hình ảnh 
- Mục tử vi (Do không có tư liệu ảnh gốc ở phiên bản này nên việc tái tạo chính xác mục này là điều bất khả thi)
- Tìm kiếm acc qua mục bạn bè
- Đổi tên tài khoản (Qua mục ứng dụng 
- Sửa thông tin tài khoản (Qua mục ứng dụng)
- Xoá tài khoản
- Mục Album 
- Kết bạn với nhau (thông qua mục ứng dụng, đã được tinh chỉnh lại giao diện)
- Mục tin nhắn
- Mục ứng dụng (chỉ để cài đặt tài khoản, đã thêm các icon)
- Đổi mật khẩu 
- Thay avatar mới (Thông qua trình duyệt)
- Xoá bài đăng (Có thể xoá trực tiếp trên app còn muốn xoá cùng lúc có thể vào mục ứng dụng 
- Đổi mật khẩu tài khoản 
- Xem số lượng người thả like

❌ Chưa hoạt động:
- Đăng blog
- Xoá bình luận và trả lời bình luận 

Tất cả các chức năng chưa hoạt động đó trong tương lai sẽ sớm được sửa lại ở các cập nhật code phiên bản mới

Để có thể chạy được nó và vá lại ứng dụng mạng xã hội này cần có điều kiện sau:
- Có app ZingMe bản cũ (Do bản đời đầu rất khó kiếm trên trong Github này tôi sẽ để file APK ở đây)
- Node JS (Bản từ v18 trở lên)
- Windows Server 2012 và Windows 8 trở lên (Ngoài ra có cách chạy trên Linux nhưng do chưa thử nên không chắc chắn nó chạy được không)
- Đã mở port 80 (Có thể sử dụng Notepad++ để chỉnh sửa cổng port sang số khác nếu muốn)

Cách để khởi chạy server:
- Chuẩn bị một con máy chạy Windows Server 2012 hoặc Windows 8 trở lên
- Mở CMD ở quyền Administrator và chạy lệnh này để mở port: "netsh advfirewall firewall add rule name="HTTP Port 80" dir=in action=allow protocol=TCP localport=80" (Nếu thích mở cổng khác có thể chỉnh sang số port mình muốn mở)
- Tạo ra thư mục riêng và dán file server.js đã tải về trên Github
- Mở CMD và gõ lệnh điều hướng thư mục đã dán file server.js ở đó
- Chạy lệnh "node serverzing.js" để khởi chạy (Khi chạy xong nó sẽ đưa ra một số file mới được tạo trên server đó)
- Cuối cùng lấy link IP mà mình đã khởi tạo server để vá ứng dụng 

Để có thể hồi sinh ứng dụng này trở lại cần phải làm theo bước sau:
- Tải sẵn file APK đã để trên Github
- Sử được công cụ APK Editor trên Android cho dễ vá hơn (Link tải: https://com-gmail-heagoo-apkeditor-pro.vi.uptodown.com/android)
- Tải công cụ đó về máy và mở APK Editor
- Tìm đến file APK cần vá đó và chọn "Full edit", sau đó chọn "Decode partial files"
- Chọn mục "File" và nhấn "Smail"
- Khi nó load xong bấm vào phần tìm kiếm và tìm "IP_SERVER_APK" (File APK đó đã được đổi sang dòng link này để vá dễ dàng hơn)
- Sau khi nó ra kết quả hãy bấm vào phần "Input keyword to search"  và dán link IP mà mình đã tái tạo server (Nếu nó được mở cổng port ngoài 80 hãy gắn thêm số port để vá, ví dụ: "192.36.67.9:36")
- Sau đó bấm ok, thoát ra và bấm vào nút cờ lê
- Khi nó đã được vá thành công thì có thể tải file APK đã vá và thưởng thức
(Ngoài ra có cách sửa file trên Windows nhưng vì khó vá nên mình đã chỉ cách tối ưu và nhanh nhất :D)

Để có thể cài đặt trực tiếp tài khoản của mình trên trình duyệt, hãy vào cái đoạn link này cùng với IP server mà mình đã tạo: http://IP_SERVER_APP/taikhoan

Note: Đây là dự án hồi sinh không chính thức nhằm đưa ứng dụng đó hoạt động trở lại thay vì nó chỉ là ứng dụng vô dụng khi ZingMe chính thức ngừng hoạt động từ năm 2020, dự án này cũng không kết nối đến máy chủ của VNG và cũng không được phía VNG ủng hộ hay tài trợ, đây là một dự án phi lợi nhuận nên rất mong mọi người không sử dụng dự án này cho mục đích thương mại 

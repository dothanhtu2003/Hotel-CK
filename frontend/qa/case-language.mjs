const translations = [
 ['homepage serves','Trang chủ tải ảnh phòng và điều hướng bằng bàn phím'],
 ['register: client','Đăng ký: chặn dữ liệu sai ở giao diện, không gửi API'],
 ['real register ->','Đăng ký → đăng nhập → hồ sơ → sửa/xóa điện thoại → đăng xuất'],
 ['duplicate registration','Đăng ký email trùng nhận 409 và thông báo rõ ràng'],
 ['wrong credentials','Sai thông tin đăng nhập nhận 401, không tạo phiên'],
 ['disabled account','Tài khoản bị khóa không đăng nhập được'],
 ['unauthenticated guard:','Chặn truy cập khi chưa đăng nhập:'],
 ['real backend role navigation and 403 UX:','Điều hướng theo vai trò và giao diện 403:'],
 ['login restores only','Đăng nhập chỉ quay lại đường dẫn được phép của vai trò'],
 ['reload restores','Tải lại trang khôi phục phiên sau xác minh backend'],
 ['authenticated 401 clears','Khóa tài khoản làm API trả 401 và xóa phiên khách'],
 ['real offline/network','Mất mạng thật, thử lại và khôi phục'],
 ['guest booking page','Trang booking khách hoạt động sau cập nhật cổng khách'],
 ['a real delayed','Mạng chậm hiển thị trạng thái tải hồ sơ'],
 ['desktop staff portal','Cổng nhân viên desktop hiển thị bảng phòng và menu đúng quyền'],
 ['reception opens the revenue','Lễ tân mở doanh thu và đổi khoảng ngày'],
 ['edit form validates','Kiểm tra form hồ sơ và xác nhận bỏ thay đổi chưa lưu'],
 ['404 route','Trang 404 có liên kết quay về hoạt động'],
 ['responsive home and login:','Trang chủ/đăng nhập không tràn màn hình:'],
 ['mobile staff portal','Menu và hồ sơ nhân viên sử dụng được ở 390px'],
 ['dev server','Server phát triển không công khai tệp môi trường riêng tư'],
 ['walk-in links','Walk-in chọn khách có sẵn, báo giá, tạo một lần và nhận phòng'],
 ['walk-in creates','Walk-in tạo hồ sơ thật và tìm được booking mới'],
 ['walk-in reports','Walk-in báo khách đã có hồ sơ; phòng bẩn không nhận khách'],
 ['guest login lands','Khách đăng nhập về trang chủ; đường dẫn cũ chuyển hướng đúng'],
 ['login from old','Đăng nhập từ đường dẫn khách cũ vẫn về trang chủ'],
 ['OpenAPI confirms','OpenAPI thực tế công bố contract của cổng khách'],
 ['homepage search →','Tìm phòng → đăng ký/đăng nhập → đặt/hủy; sở hữu và phân trang'],
 ['checked-in guest orders','Khách đang ở đặt nhiều dịch vụ, hủy đơn, xem chi phí/hóa đơn đã thu'],
 ['real booking race','Đặt trùng thực tế nhận 409 và khóa gửi lại'],
 ['cancel handles','Hủy gặp xung đột trạng thái; giao diện không lộ booking người khác'],
 ['availability loading','Tìm phòng: tải chậm, mất mạng, rỗng và responsive'],
 ['online booking hold','Giới hạn giữ phòng online áp dụng cho khách kiểm thử riêng'],
 ['live Swagger','Swagger thực tế có DTO và bảy thao tác buồng phòng'],
 ['housekeeping dashboard','Dashboard/bảng buồng phòng theo việc được giao, lọc/phân trang'],
 ['my tasks supports','Danh sách việc TODO/IN_PROGRESS/DONE, phân trang và thời điểm hoàn tất'],
 ['ownership 404','Việc người khác trả 404; không nhận việc chưa giao/sai trạng thái'],
 ['start and complete use','Bắt đầu/hoàn tất gửi body rỗng, chống nhấn đôi và cập nhật trạng thái phòng'],
 ['real start/complete','Cạnh tranh bắt đầu/hoàn tất nhận 409 và làm mới trạng thái'],
 ['reception creates a task','Lễ tân tạo việc, chống trùng, chỉ giao nhân viên buồng phòng hoạt động'],
 ['a concurrent task','Tạo công việc đồng thời nhận 409, không sinh lịch sử trùng'],
 ['admin board','Admin phân công được; công việc đã bắt đầu không được giao lại'],
 ['checkout-generated','Checkout sinh TODO trên bảng; giao việc không tạo thêm bản ghi'],
 ['guest has no housekeeping','Khách không vào được giao diện/API buồng phòng'],
 ['empty, loading','Buồng phòng: rỗng, tải chậm, mất mạng, responsive với dữ liệu thật'],
 ['housekeeping authenticated','Buồng phòng nhận 401 thì xóa phiên và về đăng nhập'],
 ['English choice','Ngôn ngữ Anh được giữ qua đăng nhập, đăng xuất và hết phiên'],
 ['Kamra Today','Bảng phòng và lịch nhiều ngày chỉ đọc dùng API thật trên desktop/tablet'],
 ['desk OpenAPI','OpenAPI lễ tân công bố khóa idempotency và kiểu tiền thanh toán'],
 ['reception dashboard totals','Lễ tân: tổng hợp, lọc/phân trang, chi tiết, xác nhận đồng thời và hủy'],
 ['booking detail returns','Chi tiết booking quay lại đúng danh sách đã lọc'],
 ['invalid check-in','Nhận phòng sai ngày nhận 409 và thông báo điều kiện cần xử lý'],
 ['full front desk stay','Toàn kỳ lưu trú: nhận phòng → dịch vụ → hóa đơn → CASH/BANK_TRANSFER → checkout'],
 ['offline payment keeps','Mất mạng giữ UUID qua reload; gửi lại không tạo khoản thu trùng'],
 ['lost response after','Mất phản hồi sau commit: đối chiếu hóa đơn không POST thu tiền lần nữa'],
 ['guest cannot enter','Khách không truy cập được khu vực/API lễ tân'],
 ['housekeeping cannot enter','Buồng phòng không truy cập được khu vực/API lễ tân'],
 ['admin has the same','Admin thực hiện thao tác lễ tân; kiểm 404 và responsive'],
 ['concurrent service completion','Dịch vụ/hóa đơn thay đổi đồng thời chặn thao tác trên dữ liệu cũ'],
 ['staff loading','Danh sách lễ tân: tải chậm, rỗng, khôi phục mạng và responsive'],
 ['authenticated staff 401','Nhân viên nhận 401 thì xóa JWT và về đăng nhập'],
];
export function vietnameseTitle(title) {
 if(title.includes('VI/EN switching'))return 'Đổi VI/EN, mở trực tiếp, tải lại và mobile – '+title.split(':')[0];
 const found=translations.find(([prefix])=>title.startsWith(prefix));
 if(!found)return title;
 if(found[0].endsWith(':'))return found[1]+title.slice(found[0].length);
 return found[1];
}
export function humanExpectation(title,module) {
 if(title.startsWith('BLOCKED'))return 'Cần chạy trên môi trường đủ điều kiện và xác minh kết quả từ hệ thống thật.';
 if(/PHÂN QUYỀN|cannot enter|no housekeeping|403 UX/.test(title))return 'Vai trò được phép truy cập đúng vùng; vai trò không được phép nhận 403; không trả dữ liệu riêng tư.';
 if(/SỞ HỮU|ownership 404/.test(title))return 'Người không sở hữu nhận 404, không có dữ liệu tài nguyên của người khác.';
 if(/BIÊN PHÒNG|PHÂN TRANG|DOANH THU \|/.test(title))return 'Dữ liệu hợp lệ/biên hợp lệ trả 200 với nội dung đúng; dữ liệu sai trả 400; vượt sức chứa không có phòng phù hợp. Giá trị mong đợi cụ thể nằm trong ma trận dữ liệu.';
 if(/mật khẩu tối thiểu/.test(title))return 'Mật khẩu 1 ký tự được chấp nhận (201) theo contract hiện có; mật khẩu rỗng bị từ chối (400).';
 if(/GIA HẠN|CHUYỂN PHÒNG/.test(title))return 'Báo giá theo giá mỗi đêm của phòng; token sai hoặc báo giá cũ bị chặn; xác nhận cập nhật đúng ngày, phòng và lịch sử; gửi lặp không cộng tiền lại.';
 if(/THU TIỀN|payment|front desk stay/.test(title))return 'Số tiền và số dư đúng, khóa gửi lặp không tạo khoản thu trùng; dữ liệu sai/thu dư bị từ chối; trả phòng chỉ thành công khi đã thanh toán đủ.';
 if(/PAYOS/.test(title))return 'Chưa cấu hình payOS trả 503; hệ thống không ghi nhận khoản tiền chưa được nhận.';
 return `Hành vi ${module.toLowerCase()} đúng kịch bản; thao tác hợp lệ cập nhật trạng thái thật; trường hợp bị chặn không gây thay đổi dữ liệu ngoài ý muốn. Chi tiết kiểm tra nằm trong các assertion bên dưới.`;
}
